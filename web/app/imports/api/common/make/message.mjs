// The words a pick and its answer are sent to Ask Slatebox as, in sentences it already reads: a design by its name, a
// presentation, a course or an infographic as their questions are answered today (start-goals.mjs goalMessage), a board or a
// flow as their own words. Words that already ask for the thing go as they were typed.
import { goalMessage, infographicAsk, makeRequest, namedTopic } from '../start-goals.mjs'
import { plainDesign } from '../design/request.mjs'
import { startAsk } from '../design/say.mjs'
import { readMake } from './read.mjs'
import { isNamed, ordersOther, spelledOut, topicFirst } from './topic-first.mjs'

// a kind whose own name reads as something else in a sentence, by the name designs are asked for (design/request.mjs)
const ASKED_AS = { post: 'social post', card: 'greeting card', story: 'Instagram story', logo: 'logo', shirt: 't-shirt design', 'photo-page': 'photo book page', size: 'design' }
const a = (label) => `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label.replace(/^[A-Z](?=[a-z])(?!nstagram)/, (letter) => letter.toLowerCase())}`
const A_TALK = /^(?:an? |my |our |the )?(?:talk|speech|keynote|lecture|presentation|slides|deck|slide ?show)(?: (?:about|on|for|of)|:) (?=\S)/i
/** A kind by its name alone, as a request: "Make an invitation". */
export const bareMessage = (row) => `Make ${a(ASKED_AS[row.id] ?? row.label)}`
export function makeMessage(row, text) {
  const typed = String(text ?? '').trim(), words = row?.opens === 'topic' ? spelledOut(typed) : typed
  if (!row || !words) return words
  // ("open my presentation", "delete flyer": something else than making one, for the agent to read as it stands)
  if (ordersOther(words, row.id, [row.label, ...row.words])) return typed
  const first = topicFirst(words, row.id)
  // (how it should be stays with it: "vertical coffee infographic")
  if (first) return first.whole ? (row.id === 'infographic' ? `Make ${/^[aeiou]/i.test(first.whole) ? 'an' : 'a'} ${first.whole}` : goalMessage(row.id, first.whole)) : goalMessage(row.id, first.topic)
  // The page reads "back to school night flyer, September 9" as a flyer; the conversation it is sent to reads fewer sentences.
  // So the words go as they were typed only where it reads the same thing in them, and with the kind's name before them otherwise.
  // A presentation goes as it was typed where the conversation makes one of it. Else its topic does: "a talk about our retro" is about the retro.
  if (row.id === 'presentation') {
    if (makeRequest(words, { empty: true })) return words
    // (a sentence that names one and is not understood is never what it is about: the agent reads it as it stands)
    return isNamed(words, row.id) && !A_TALK.test(words) ? typed : goalMessage(row.id, words.replace(A_TALK, ''))
  }
  // (a course or an infographic in another language: what it is about, where the conversation reads its name only in English)
  const named = row.opens === 'topic' ? namedTopic(words.replace(/\s+/g, ' '), row.id) : null
  if (named) return row.id === 'infographic' && infographicAsk(words) ? words : goalMessage(row.id, named.brief)
  if (readMake(words).kinds.includes(row.id) && (row.opens !== 'design' || (plainDesign(words) ?? startAsk(words))?.id === (row.id === 'size' ? null : row.id))) return words
  if (row.opens === 'topic') return goalMessage(row.id, words)
  if (row.opens !== 'design') return words
  // (a gift certificate is money or an hour of something, and no award: by its own name)
  if (row.id === 'certificate' && /\bgift certificates?\b/i.test(words)) return /^(?:an? |my |our )?gift certificates?$/i.test(words) ? 'Make a gift certificate' : startAsk(words) ? words : `Make a gift certificate: ${words}`
  // ("ticket" says no more than its name; "Urkunde" says the language too)
  return words.toLowerCase() === row.label.toLowerCase() ? bareMessage(row) : `${bareMessage(row)}: ${words}`
}
