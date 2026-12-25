// The sizes of one design say one thing. A sentence changes the words on all of them (act.mjs); a line changed by hand is changed on its
// own page, and the others say the old thing until somebody makes them agree. This finds those lines and says them. Pure.
import { kindOf, setOf, spoken, wordsOf } from './pages.mjs'

const said = (o) => wordsOf(o).replace(/\s+/g, ' ').trim()
const PLAIN = /^(?:name|first|second|day|date|time|hours|place|venue|location|address|where|reply|rsvp|contact|phone|email|website|number)$/i
const sameSize = (a, b) => Math.abs(a.box.width - b.box.width) < 1 && Math.abs(a.box.height - b.box.height) < 1
const lines = (page) => { const by = new Map(); for (const o of page.parts) if (kindOf(o) === 'words' && o.partName) by.set(String(o.partName).toLowerCase(), [...(by.get(String(o.partName).toLowerCase()) ?? []), o]); return by }
/** The lines of two pages that are one line of the design: [[o, its fellow]]. Of several that are called the same, those that say the same go together first. */
function pairs(page, mate) {
  const mine = lines(page), theirs = lines(mate), out = []
  for (const [part, all] of mine) {
    // (the back of a card, or its inside, has a headline of its own; its name and its address are the front's)
    if (sameSize(page, mate) && !PLAIN.test(part)) continue
    const left = [...(theirs.get(part) ?? [])], rest = all.filter((o) => { const at = left.findIndex((one) => said(one) === said(o)); if (at >= 0) left.splice(at, 1); return at < 0 })
    if (rest.length === 1 && left.length === 1) out.push([rest[0], left[0]])
  }
  return out
}

/** The lines this page says otherwise than the pages that go with it: [{ o, text, others: [{ page, o, text }] }], in the order of the page. */
export function differing(pages, page) {
  const found = new Map()
  for (const mate of page ? setOf(pages, page).filter(({ id }) => id !== page.id) : []) for (const [o, other] of pairs(page, mate)) {
    if (!found.has(o.id)) found.set(o.id, { o, text: said(o), others: [] })
    found.get(o.id).others.push({ page: mate, o: other, text: said(other) })
  }
  return page ? page.parts.flatMap(({ id }) => found.get(id) ?? []) : []
}

const cut = (text) => `“${text.length > 48 ? `${text.slice(0, 45).trimEnd()}…` : text}”`
const the = (pages) => { const names = [...new Set(pages.map(({ name }) => spoken(name)))]; return names.length > 2 ? 'the other pages' : names.map((name) => `the ${name}`).join(' and ') }
const Cap = (text) => text[0].toUpperCase() + text.slice(1)
const byText = (others) => { const out = new Map(); for (const one of others) out.set(one.text, [...(out.get(one.text) ?? []), one.page]); return [...out] }

/** 'The invitation says “Saturday January 30”, and the story “Sunday January 24”.' */
export const differWords = (page, { text, others }) => `The ${spoken(page.name)} says ${cut(text)}, and ${byText(others).map(([other, on]) => `${the(on)} ${cut(other)}`).join(', and ')}.`
/** 'The story still says “Sunday January 24”.', right after the line was changed on another page. */
export const stillWords = ({ others }) => byText(others).map(([text, on]) => `${Cap(the(on))} still ${on.length > 1 && the(on) !== `the ${spoken(on[0].name)}` ? 'say' : 'says'} ${cut(text)}.`).join(' ')
/** Each wording of a line, this page's first. */
export const wordings = ({ text, others }) => [...new Set([text, ...others.map((one) => one.text)])]
/** " The invitation says “Saturday January 30”, and the story “Sunday January 24”. Say …", for a reply that hands the design on. '' when the pages agree. */
export function differNote(pages, page) {
  const lines = differing(pages, page), more = lines.length - 1
  return lines.length ? ` ${differWords(page, lines[0])}${more ? ` ${more} more ${more > 1 ? 'lines differ' : 'line differs'}.` : ''} Say “is it ready?” to choose one.` : ''
}
