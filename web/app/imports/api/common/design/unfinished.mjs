// What still stands in for something on a design about to be handed on: words that say what goes there (samples.mjs) and places
// for a photo that is not there yet (empty-place.mjs). One sentence for both, the same at Download, Send, Print and Publish, and
// in the answer of an agent's export. The browser loads this with the panel that asks. Pure.
import { emptyPlaces, emptyPlacesWords } from './empty-place.mjs'
import { standInsOn, worthNaming } from './samples.mjs'

const NAMED = 2
const plain = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
const quoted = (text) => `“${[...text].length > 34 ? `${[...text].slice(0, 33).join('').trim()}…` : text}”`

/** On these pages (readPages): { words: [{ id, text }], places: [{ id, page }], first: the one Go to it shows, state: the same as long as nothing of it changes }, or null for nothing. */
export function unfinishedOn(pages) {
  const words = pages.flatMap((page) => standInsOn(page.parts).map(({ id, text }) => ({ id, text: plain(text) }))), places = emptyPlaces(pages)
  if (!words.length && !places.length) return null
  const all = new Set([...words, ...places].map(({ id }) => id)), first = pages.flatMap(({ parts }) => parts).find(({ id }) => all.has(id)).id
  return { words, places, first, state: JSON.stringify([pages.map(({ id }) => id), words.map(({ id, text }) => [id, text]), places.map(({ id }) => id)]) }
}

/** What is said of it. alone: the design has one page, so no page is named. */
export function unfinishedWords({ words, places }, { alone = false } = {}) {
  const names = worthNaming([...new Set(words.map(({ text }) => text))])
  const more = names.length - NAMED, said = names.slice(0, NAMED).map(quoted), list = more > 0 ? `${said.join(', ')} and ${more} more` : said.join(' and ')
  const stand = names.length ? `${list} ${names.length > 1 ? 'are still stand-ins' : 'is still a stand-in'}` : ''
  if (!places.length) return `${stand}.`
  const photo = emptyPlacesWords(places, { alone })
  return stand ? `${stand}, and ${/^The /.test(photo) ? `t${photo.slice(1)}` : photo}` : photo
}

/** What whoever gets it would find there. by: 'file' or 'visitors'. */
export function unfinishedSeen({ words, places }, by) {
  if (!words.length) return by === 'file' ? 'The file has a plain area there.' : 'Visitors see a plain area there.'
  const area = places.length > 1 ? 'plain areas for the photos' : 'a plain area for the photo'
  const photo = places.length ? (by === 'file' ? `, with ${area}` : `, and see ${area}`) : ''
  return `${by === 'file' ? 'The file says' : 'Visitors read'} just that${photo}.`
}
