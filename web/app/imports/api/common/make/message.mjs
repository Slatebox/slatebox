// The words a pick and its answer are sent to Ask Slatebox as, in sentences it already reads: a design by its name, a
// presentation, a course or an infographic as their questions are answered today (start-goals.mjs goalMessage), a board or a
// flow as their own words. Words that already ask for the thing go as they were typed.
import { goalMessage, makeRequest } from '../start-goals.mjs'
import { plainDesign } from '../design/request.mjs'
import { startAsk } from '../design/say.mjs'
import { readMake } from './read.mjs'

// a kind whose own name reads as something else in a sentence, by the name designs are asked for (design/request.mjs)
const ASKED_AS = { post: 'social post', card: 'greeting card', story: 'Instagram story', logo: 'logo', shirt: 't-shirt design', 'photo-page': 'photo book page', size: 'design' }
const a = (label) => `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label.replace(/^[A-Z](?=[a-z])(?!nstagram)/, (letter) => letter.toLowerCase())}`
const A_TALK = /^(?:an? |my |our |the )?(?:talk|speech|keynote|lecture|presentation|slides|deck|slide ?show)(?: (?:about|on|for|of)|:) (?=\S)/i
/** A kind by its name alone, as a request: "Make an invitation". */
export const bareMessage = (row) => `Make ${a(ASKED_AS[row.id] ?? row.label)}`
export function makeMessage(row, text) {
  const words = String(text ?? '').trim()
  if (!row || !words) return words
  // The page reads "back to school night flyer, September 9" as a flyer; the conversation it is sent to reads fewer sentences.
  // So the words go as they were typed only where it reads the same thing in them, and with the kind's name before them otherwise.
  // A presentation goes as it was typed where the conversation makes one of it. Else its topic does: "a talk about our retro" is about the retro.
  if (row.id === 'presentation') return makeRequest(words, { empty: true }) ? words : goalMessage(row.id, words.replace(A_TALK, ''))
  if (readMake(words).kinds.includes(row.id) && (row.opens !== 'design' || (plainDesign(words) ?? startAsk(words))?.id === (row.id === 'size' ? null : row.id))) return words
  if (row.opens === 'topic') return goalMessage(row.id, words)
  if (row.opens !== 'design') return words
  return `${bareMessage(row)}: ${words}`
}
