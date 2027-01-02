/**
 * What a plan is refused for though it can be read: the agent writes an id that is not on the fact sheet ("f1-marker-unused",
 * "nonexistent_placeholder") where a number goes, or ends its plan after the picture. One such cell cost the whole plan, and the
 * second time the person got no page at all. Here the id is read where it can only mean one fact, and its number is left out where
 * it cannot; and numbers with no section to show them get one, from the fact sheet and nothing else. No Meteor here.
 */
import { parseNumber, showsValue } from '../../imports/api/common/infographics/model.mjs'
import { contentFrom, factRefs } from './content.mjs'
import { withoutUnsourced } from './no-source.mjs'

// every { fact: id } in a plan, changed by read(id)
const eachRef = (value, read) => {
  if (Array.isArray(value)) return value.map((one) => eachRef(one, read))
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, key === 'fact' && typeof one === 'string' ? read(one) : eachRef(one, read)]))
}

/** A plan whose ids are all on the fact sheet → { raw, read: ids read as the fact they begin with, out: ids with no fact, whose numbers are left out } */
export function mendRefs(raw, facts) {
  const ids = new Set(facts.map(({ id }) => id)), read = [], out = new Set()
  if (!Array.isArray(raw?.sections)) return { raw, read, out: [] }
  const sections = eachRef(raw.sections, (id) => {
    if (ids.has(id)) return id
    // "f1-marker-unused" begins with one fact and goes on with what is no number: "f12" is never read as f1
    const meant = /^\s*(f\d+)(?!\d)/i.exec(id)?.[1].toLowerCase()
    // ("f1-f2" and "f1_minus_f9" name two: which one the cell means nobody can say, so its number goes)
    const named = new Set((id.match(/(?<![a-z])f\d+/gi) ?? []).map((one) => one.toLowerCase()))
    if (meant && ids.has(meant) && named.size === 1) { read.push(id); return meant }
    out.add(id)
    return id
  })
  const next = { ...raw, sections }
  if (!out.size) return { raw: next, read, out: [] }
  // left out as a number with no source is when somebody says "take them out": an event stays an event, an item that is its number goes
  const content = contentFrom(next, facts)
  const none = [...out].map((id) => ({ id, text: '', display: '\uFFFF', status: 'unsourced' }))
  return { raw: { ...next, sections: withoutUnsourced({ ...content, facts: [...facts.map((fact) => ({ ...fact, approved: true })), ...none] }).content.sections }, read, out: [...out] }
}

const DRAWN_TO_SCALE = new Set(['bar', 'ring', 'segmented', 'funnel'])
// the one number a text prints, or null where it prints none or more than one ("1 in 4", "2006 to 2018"), or one that can be read two ways
// ("1.234 km") or in a word not known here ("3 lakh")
const ONE_NUMBER = /\d+(?:[.,]\d+|[ \u00a0\u202f'’]\d{3}(?!\d))*/g
const TWO_WAYS = /(?<![\d.,])\d{1,3}\.\d{3}(?![.,]?\d)|\d\s*(?:lakh|crore|[万萬亿億만억조兆千百])/iu
const onlyNumber = (display) => ((String(display).match(ONE_NUMBER) ?? []).length === 1 && !TWO_WAYS.test(display) ? parseNumber(display) : null)
// a value that is the number read times ten thousand, a million...: the word that says so was not understood, and neither is sure
const wordMissed = (value, shown) => { const tens = Math.log10(Math.abs(value / shown)); return Number.isFinite(tens) && tens > 1.99 && Math.abs(tens - Math.round(tens)) < 0.02 }
/**
 * The facts of a plan as the page can print them. What is printed is what counts: a value beside it that says something else
 * ("37.4 billion tonnes", 37.4) is the one that is printed, and a bar whose fact has no value is as long as its number says. What was
 * worked out from a number with no source has none either. No plan asked for again could mend these: they are not the plan's.
 */
export function mendFacts(content) {
  const scaled = new Set(factRefs(content.sections.filter(({ kind }) => DRAWN_TO_SCALE.has(kind))).map(({ fact }) => fact))
  return { ...content, facts: content.facts.map((given) => {
    const computed = given.source?.kind === 'computed'
    let fact = given
    if (computed && (given.status !== 'computed' || !showsValue(given))) fact = { ...given, source: { kind: 'none' }, status: 'unsourced' }
    else if (computed) return given
    if (showsValue(fact) && (fact.value !== undefined || !scaled.has(fact.id))) return fact
    const { value: _said, ...rest } = fact, shown = onlyNumber(fact.display)
    return shown === null || wordMissed(_said, shown) ? rest : { ...rest, value: shown }
  }) }
}

const OF_SOURCES = /fact[ -]?sheet|sourced?\b|sources\b|vet\b|vetted|verif|faktenblatt|datenblatt|quellen?\b|hoja de datos|fuentes?\b|folha de fa|fontes?\b|fiche|données fournies/iu
const flat = (text) => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/**
 * The foot of a page says where its numbers come from, and the server says that from the facts themselves. An agent's own line there
 * ("All figures are taken from the fact sheet provided") is left out where a number has no source, or where it speaks of sources at
 * all. What the person asked to have there stays (words: their message).
 */
export function mendFoot(content, words = '') {
  const open = content.facts.some(({ status }) => status === 'unsourced'), theirs = ` ${flat(words)} `
  return { ...content, sections: content.sections.map((section) => {
    const { note, ...data } = section.data ?? {}
    if (section.kind !== 'footer' || !note || theirs.includes(` ${flat(note)} `) || !(open || OF_SOURCES.test(note))) return section
    return { ...section, data }
  }) }
}

const PER_SECTION = 4, MOST = 8
/**
 * The plan that is left when none the agent wrote can be used: its title, and each fact as it stands on the sheet, its number over its
 * own words. → a plan, or null where there is no number to show.
 */
export function plainPlan(raw, facts) {
  const told = facts.filter(({ text, display }) => String(text ?? '').trim() && String(display ?? '').trim()).slice(0, MOST)
  if (!told.length) return null
  // (no title: settlePlan gives it one from the topic, as any other plan)
  const title = typeof raw?.title === 'string' ? raw.title.trim() : ''
  const sections = []
  for (let at = 0; at < told.length; at += PER_SECTION) sections.push({ id: `numbers-${sections.length + 1}`, kind: 'stat', emphasis: sections.length ? 'normal' : 'hero', data: { items: told.slice(at, at + PER_SECTION).map(({ id, text }) => ({ label: short(text), value: { fact: id } })) } })
  return { title, ...(raw?.lang && { lang: raw.lang }), keyMessage: title || short(told[0].text), sections: [...sections, { id: 'footer', kind: 'footer', data: { sources: true } }], variants: [{ styleId: 'editorial', layout: 'stack' }] }
}
const short = (text, most = 80) => {
  const words = String(text).replace(/\s+/g, ' ').trim()
  return words.length <= most ? words : `${words.slice(0, most - 1).replace(/\s+\S*$/, '')}…`
}

// what stands where words were to come, and nothing else: "placeholder", "unused_placeholder", "TBD", "lorem ipsum"
const NO_WORDS = /^[\s\p{P}]*(?:(?:(?:text|label|title|value|name|note|item)[ _-])?\w*place[ _-]?holders?\w*(?:[ _-](?:text|label|title|value|name|note|item|content|words?|here|\d+))*|platzhalter(?:text)?|(?:texto )?marcador de posici[oó]n|marcador de posição|espacio reservado|espaço reservado|espace réservé|segnaposto|lorem ipsum.*|tb[ad]|dummy[ -]text|x{3,})?[\s\p{P}]*$/iu
const LISTS = { stat: 'items', bar: 'items', ring: 'items', segmented: 'items', funnel: 'stages', process: 'steps', timeline: 'events' }
const LEAST = { stat: 1, ring: 1 } // (any other list needs two)
/**
 * No item is printed under the word an agent wrote where words were to come. It has the words of its fact, or goes where its fact stands
 * beside it already or it has none, and a list with too few left goes whole; a heading, a note, a callout or a line under the title that
 * is such a word goes, and a key message is the title. words: the person's message (a page about placeholders says so).
 */
export function mendWords(content, words = '') {
  const theirs = ` ${flat(words)} `, about = /place[ _-]?holder/iu.test(words), none = (text) => typeof text === 'string' && text.trim() !== '' && NO_WORDS.test(text) && !(flat(text) && theirs.includes(` ${flat(text)} `)) && !(about && /place[ _-]?holder/iu.test(text))
  const without = (one, keys) => Object.fromEntries(Object.entries(one).filter(([key, text]) => !(keys.includes(key) && none(text))))
  const facts = new Map(content.facts.map((fact) => [fact.id, fact]))
  const sections = content.sections.flatMap((given) => {
    if (given.kind === 'callout' && none(given.data?.text)) return []
    const headed = without(given, ['heading']), section = headed.data && ['title', 'callout'].includes(headed.kind) ? { ...headed, data: without(headed.data, ['subtitle', 'kicker', 'note']) } : headed, key = LISTS[section.kind], list = section.data?.[key]
    if (!Array.isArray(list)) return [section]
    const items = list.map((item) => (item && typeof item === 'object' ? without(item, ['note']) : item))
    const shown = new Set(items.filter((item) => !none(item?.label)).map((item) => item?.value?.fact))
    const kept = items.flatMap((item) => {
      if (!none(item?.label)) return [item]
      const fact = facts.get(item.value?.fact)
      if (!fact?.text || none(fact.text) || shown.has(fact.id)) return []
      shown.add(fact.id)
      return [{ ...item, label: short(fact.text) }]
    })
    if (kept.length === list.length) return [{ ...section, data: { ...section.data, [key]: kept } }]
    // (and parts of a whole are no whole without one of them)
    if (section.kind === 'segmented' || kept.length < (LEAST[section.kind] ?? 2)) return []
    const { highlight: _which, ...data } = section.data // (it counts the bars that were there)
    return [{ ...section, data: { ...data, [key]: kept } }]
  })
  return { ...without(content, ['subtitle', 'kicker']), ...(none(content.keyMessage) && { keyMessage: content.title }), sections }
}
