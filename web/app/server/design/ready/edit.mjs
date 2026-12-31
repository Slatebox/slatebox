// What a page made from a template lets the agent ask for in a conversation: its words by their places, more or fewer of a story, a
// date or a dish, and the same words in another size. exec/design-action.mjs offers it beside the changes any page takes; again.mjs
// lays the page out. Pure.
import { TEMPLATES } from './index.mjs'
import { sizeFor } from './choose.mjs'
import { contentNow } from './again.mjs'
import { specOf, textsIn } from './guard.mjs'
import { FAMILIES } from './lib/families.mjs'

/** Every place a text can stand in, as the agent names it: "stories.0.title (44 letters)", a list with how many it takes. */
function placesOf(parts, at = '') {
  return Object.entries(parts).flatMap(([key, spec]) => {
    const here = at ? `${at}.${key}` : key
    if (Array.isArray(spec)) return spec[2] === 'code' ? [] : [`${here} (${spec[0]} letters)`]
    return placesOf(spec.of, spec.most ? `${here}.0 to ${spec.most - 1}` : here)
  })
}
const MOST = 40
/** found: { record, pageId } (records.mjs of), or null. → what design-action.mjs offers, or null. */
export function layoutOf(found, nodes) {
  const facts = found && TEMPLATES.find(({ id }) => id === found.record.template)
  if (!facts) return null
  const { record, pageId } = found, { content } = contentNow(record, nodes, pageId)
  return {
    pageId,
    place: { words: Object.fromEntries(textsIn(content, record.family).map(({ part, text }) => [part, text])), places: placesOf(FAMILIES[record.family].parts) },
    says: 'to add or take away a story, a date, a fact, a dish or a guest, to write one about something else, or to change words in several places at once',
    say: 'parts ([{part, text}]: only the places that change, named as in layout.places, counted from 0; an empty text takes it off). Everything else stays. Write only what the person said or asked you to write: no number, day, name, price or offer they did not give',
    /** The page laid out again as it is: what is kept off it comes with the request (held-asked.mjs). */
    asIs: () => ({ record, pageId, parts: [], texts: textsIn(content, record.family).map(({ text }) => text) }),
    /** parts as said → the change, or null when nothing in it can be done. */
    read(parts) {
      const list = (Array.isArray(parts) ? parts : []).slice(0, MOST).map((one) => ({ part: String(one?.part ?? '').replace(/\[(\d+)\]/g, '.$1'), text: typeof one?.text === 'string' ? one.text.replace(/[<>]/g, '').trim().slice(0, 900) : '' }))
        .filter(({ part }) => specOf(record.family, part) && specOf(record.family, part)[2] !== 'code')
      return list.length ? { record, pageId, parts: list } : null
    },
    /** Another size, where this template has a page of that shape. */
    sized: (page) => (page?.width > 0 && page.height > 0 && sizeFor(facts, page) ? { record: { ...record, content }, pageId, page } : null),
  }
}
