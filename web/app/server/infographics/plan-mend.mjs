/**
 * What a plan is refused for though it can be read: the agent writes an id that is not on the fact sheet ("f1-marker-unused",
 * "nonexistent_placeholder") where a number goes, or ends its plan after the picture. One such cell cost the whole plan, and the
 * second time the person got no page at all. Here the id is read where it can only mean one fact, and its number is left out where
 * it cannot; and numbers with no section to show them get one, from the fact sheet and nothing else. No Meteor here.
 */
import { contentFrom } from './content.mjs'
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
    if (meant && ids.has(meant)) { read.push(id); return meant }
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
