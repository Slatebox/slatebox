// The words a pick and its answer are sent to Ask Slatebox as, in sentences it already reads: a design by its name, a
// presentation, a course or an infographic as their questions are answered today (start-goals.mjs goalMessage), a board or a
// flow as their own words. Words that already ask for the thing go as they were typed.
import { goalMessage, infographicAsk, makeRequest, namedTopic } from '../start-goals.mjs'
import { plainDesign } from '../design/request.mjs'
import { startAsk } from '../design/say.mjs'
import { readMake } from './read.mjs'
import { spelledOut, sureWish } from './ways.mjs'

// a kind whose own name reads as something else in a sentence, by the name designs are asked for (design/request.mjs)
const ASKED_AS = { post: 'social post', card: 'greeting card', story: 'Instagram story', logo: 'logo', shirt: 't-shirt design', 'photo-page': 'photo book page', size: 'design' }
const a = (label) => `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label.replace(/^[A-Z](?=[a-z])(?!nstagram)/, (letter) => letter.toLowerCase())}`
/** A kind by its name alone, as a request: "Make an invitation". */
export const bareMessage = (row) => `Make ${a(ASKED_AS[row.id] ?? row.label)}`
// (said in the language they write in, or were asked in: the English sentence would have it made in English)
const ABOUT = { de: ['Präsentation über', 'Infografik über'], es: ['Presentación sobre', 'Infografía sobre'], pt: ['Apresentação sobre', 'Infográfico sobre'], fr: ['Présentation sur', 'Infographie sur'], it: ['Presentazione su', 'Infografica su'] }
const about = (row, topic, lang) => goalMessage(row.id, topic).replace(/^Make an? (presentation|infographic) about /, (all, kind) => (ABOUT[lang] ? `${ABOUT[lang][kind === 'presentation' ? 0 : 1]} ` : all))
/** The words a pick and its answer go out as. lang: what they were asked in, where that is known. */
export function makeMessage(row, text, { lang = null } = {}) {
  const typed = String(text ?? '').trim(), words = row?.opens === 'topic' ? spelledOut(typed) : typed
  if (!row || !words) return words
  if (row.opens === 'topic') {
    // as they were typed where the conversation makes one of it
    if (row.id === 'presentation' ? makeRequest(words, { empty: true }) : row.id === 'infographic' && infographicAsk(words)) return words
    const sure = sureWish(words, row.id), named = (row.id === 'presentation' ? null : namedTopic(words.replace(/\s+/g, ' '), row.id)?.brief) ?? (row.id === 'course' && sure?.lang === 'en' ? null : sure?.topic)
    if (named) return about(row, named, sure?.lang)
    // a sentence that names one and is not sure is never what it is about: the agent reads it as it stands
    return readMake(words).kinds.includes(row.id) ? typed : about(row, words, lang)
  }
  // The page reads "back to school night flyer, September 9" as a flyer; the conversation it is sent to reads fewer sentences.
  // So the words go as they were typed only where it reads the same thing in them, and with the kind's name before them otherwise.
  if (readMake(words).kinds.includes(row.id) && (row.opens !== 'design' || (plainDesign(words) ?? startAsk(words))?.id === (row.id === 'size' ? null : row.id))) return words
  if (row.opens !== 'design') return words
  // (a gift certificate is money or an hour of something, and no award: by its own name)
  if (row.id === 'certificate' && /\bgift certificates?\b/i.test(words)) return /^(?:an? |my |our )?gift certificates?$/i.test(words) ? 'Make a gift certificate' : startAsk(words) ? words : `Make a gift certificate: ${words}`
  // ("ticket" says no more than its name; "Urkunde" says the language too)
  return words.toLowerCase() === row.label.toLowerCase() ? bareMessage(row) : `${bareMessage(row)}: ${words}`
}

// what somebody does with one there is ("Review presentation", "finish the presentation"): a label, and a note of it is right
const TO_DO = /^\s*(?:review|finish|prepare|practi[cs]e|rehearse|give|send|share|print|check|edit|upload|watch|book|plan|start|present|hold|update|fix|read|show|open|discuss|move)(?!\p{L})|(?<!\p{L})(?:the|our|my|your|his|her|their|this|that|next|last)(?!\p{L})/iu
/**
 * Whether these words name an infographic or a presentation to be made ("global warming infographic", "volcano presentation"): its
 * name last, or what it is about after it. With no agent to make it, a note of those words is never what was meant. Typed steps and
 * lines, a label and a to-do are.
 */
export function namesAbout(message) {
  const words = String(message ?? '').trim()
  if (!words || /\n|→|->/.test(words) || TO_DO.test(words)) return false
  const ends = readMake(words.split(/\s+/).at(-1)).kinds
  return ends.includes('infographic') || ends.includes('presentation') || infographicAsk(words) || Boolean(makeRequest(words, { empty: true }))
}
