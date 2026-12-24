// The words a pick and its answer are sent to Ask Slatebox as, in sentences it already reads: a design by its name, a
// presentation, a course or an infographic as their questions are answered today (start-goals.mjs goalMessage), a board or a
// flow as their own words. Words that already ask for the thing go as they were typed.
import { goalMessage } from '../start-goals.mjs'
import { readMake } from './read.mjs'

const LONGEST = 1200
// a kind whose own name reads as something else in a sentence, by the name designs are asked for (design/request.mjs)
const ASKED_AS = { story: 'Instagram story', logo: 'logo', shirt: 't-shirt design', 'photo-page': 'photo book page', size: 'design' }
const a = (label) => `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label.replace(/^[A-Z](?=[a-z])(?!nstagram)/, (letter) => letter.toLowerCase())}`
export function makeMessage(row, text) {
  const words = String(text ?? '').trim()
  if (!row || !words || readMake(words).kinds.includes(row.id)) return words.slice(0, LONGEST)
  if (row.opens === 'topic') return goalMessage(row.id, words)
  if (row.opens !== 'design') return words.slice(0, LONGEST)
  return `Make ${a(ASKED_AS[row.id] ?? row.label)}: ${words}`.slice(0, LONGEST)
}
