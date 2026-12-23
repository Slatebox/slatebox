// A name someone typed (a person's, a team's, a slate's, a course's) as an email from Slatebox says it: one line, and no
// web address in it, so nobody's mail program makes a link of it. An address with a path goes; "acme.com" reads
// "acme com". A dot that makes no address stays as it was typed: "J.R. Smith", "St.John", "Q4.2 plan", "Node.js".
import { INTERNET_ENDINGS } from './internet-endings.mjs'

const READ_LETTERS = 1000 // what is looked at, however long the text is
const DOT = '[.\\u2024\\u3002\\uFF0E\\uFF61]'
const JOINED_DOT = new RegExp(`[\\u200C\\u200D]+${DOT}[\\u200C\\u200D]*|${DOT}[\\u200C\\u200D]+`, 'gu')
const LINK = /(?<![\p{L}\p{N}])(?:[a-z][a-z0-9+.-]{0,20}:\/\/|mailto:|www[.\u2024\u3002\uFF0E\uFF61])\S*/giu
// an address and what follows it: evil.com/pay, evil.com:80, evil.com?x
const ADDRESS_WITH_MORE = new RegExp(`(?:[\\p{L}\\p{N}\\p{M}_-]+${DOT})+(xn--[a-z0-9-]+|[\\p{L}\\p{M}]+)(?:[/?#]|:\\d)\\S*`, 'giu')
const DOT_IN_ADDRESS = new RegExp(`(?<=[\\p{L}\\p{N}\\p{M}_-])${DOT}(?=(xn--[a-z0-9-]+|[\\p{L}\\p{M}]+)(?![\\p{L}\\p{N}\\p{M}]))`, 'giu')

const ending = (word) => /^xn--/i.test(word) || INTERNET_ENDINGS.has(word.normalize('NFKC').toLowerCase())

export function nameInMail(value, most = 80) {
  const text = String(value ?? '').slice(0, READ_LETTERS)
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/(?![\u200C\u200D])\p{Cf}/gu, '') // invisible letters, but the two that join letters and emoji
    .replace(JOINED_DOT, '.')
    .replace(LINK, ' ')
    .replace(ADDRESS_WITH_MORE, (all, word) => (ending(word) ? ' ' : all))
    .replace(DOT_IN_ADDRESS, (dot, word) => (ending(word) ? ' ' : dot))
    .replace(/\s+/g, ' ').trim()
  return [...text].slice(0, most).join('').trim()
}
