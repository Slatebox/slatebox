// Whether the page wrote a request: the words a pick or an answer goes out as (message.mjs, start-goals.mjs) begin in one of a few ways,
// with the person's own words behind. Such a request is never steps or lines somebody typed, whatever stands in it. Read on the server.
import { goalMessage, presentationDraw } from '../start-goals.mjs'
import { MAKE } from './list.mjs'
import { bareMessage, makeMessage } from './message.mjs'

// Taken from what writes them, with a made-up word for the person's: a new sentence there is known here by itself.
const WORD = 'qzx', LINK = 'https://qzx.example/a', LANGS = [null, 'de', 'es', 'pt', 'fr', 'it']
const before = (sentence, word) => (sentence.includes(word) ? sentence.slice(0, sentence.indexOf(word)) : '')
const BEGINNINGS = [...new Set([
  before(presentationDraw(WORD), WORD),
  ...['presentation', 'infographic', 'course'].flatMap((id) => [before(goalMessage(id, WORD), WORD), before(goalMessage(id, LINK), LINK)]),
  ...MAKE.filter(({ opens }) => opens === 'design' || opens === 'topic').flatMap((row) => [`${bareMessage(row)}: `, ...LANGS.map((lang) => before(makeMessage(row, WORD, { lang }), WORD))]),
  'Make a gift certificate: ', // (message.mjs, where the words name one)
].filter(Boolean))]

export const writtenByPage = (message) => { const words = String(message ?? '').trim(); return BEGINNINGS.some((one) => words.length > one.length && words.startsWith(one)) }
