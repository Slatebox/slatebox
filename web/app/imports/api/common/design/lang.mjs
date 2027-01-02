// The language a design is asked for in, decided in one place: the finished pages (server/design/ready), what is said of them, and the
// words on their cards in the browser. Pure.
import { tongueOf } from '../make/read.mjs'
import { LANGS } from './samples.mjs'

export const plain = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/ß/g, 'ss').replace(/[’‘`´]/g, "'").replace(/[^\p{L}\p{N}'.,;:!?()\n&-]+/gu, ' ').replace(/ +/g, ' ').trim()
export const LANG_WORDS = { en: 'the and for our your with is we to of at on from a an in by my you are have has it be', es: 'el la los las para con un una nuestra nuestro del y en es somos por cartel folleto tarjeta certificado visita cumpleaños', pt: 'o os para com um uma nossa nosso minha minhas meu meus do da e em é não você cardápio cartaz cartão convite folheto certificado visita aniversário', fr: 'le la les pour avec un une notre nos du et est nous des à affiche certificat carte visite vœux anniversaire', de: 'der die das für mit eine unser unsere und ist wir am im zum visitenkarte urkunde zertifikat plakat flugblatt handzettel grußkarte dankeskarte geburtstagskarte einladung geburtstag' }
/** "Make a business card: ", as the page puts it before what they typed (make/message.mjs). */
export const OURS = /^\s*make an? (?:[\p{L}-]+ ){0,3}[\p{L}-]+: (?=\S)/iu
// ("un volantino per la festa" is laid out as a page all the same: only its name is Italian to us, and a page has its finished layouts by langOf)
const ITS_NAMES = /(?<!\p{L})(?:biglietto|locandina|volantino|attestato)(?!\p{L})/giu
// (no other language here ends a word so)
const ITS_ENDING = /\p{L}(?:ção|ções)(?!\p{L})/iu
/** The language of some words among ours, or null when it is another one. */
export function langOf(text) {
  const other = tongueOf(String(text ?? '').replace(ITS_NAMES, ' '))?.id
  if (other && !LANGS.includes(other)) return null
  // (an address is no word of any language: "info@studio.com" is not the Portuguese "com")
  // (nor is the "Make a business card: " the page puts before "Visitenkarte" theirs: make/message.mjs)
  const all = plain(String(text ?? '').replace(OURS, '').replace(/(?<!\S)\S*[@.](?=[\p{L}\d])\S*/gu, ' ')).match(/\p{L}+/gu) ?? [], count = (lang) => { const list = new Set(LANG_WORDS[lang].split(' ').map(plain)); return all.filter((word) => list.has(word)).length }
  const best = LANGS.map((lang) => [lang, count(lang) + (lang === other || (lang === 'pt' && ITS_ENDING.test(text)) ? 3 : 0)]).sort((a, b) => b[1] - a[1])[0]
  return best[1] > 0 ? best[0] : 'en'
}

// ("la", "del" and "con" are words of Italian as much as of Spanish: they tell nothing)
const SHARED = new Set('la le un una con del da e'.split(' '))
const NEIGHBORS = new Set('di della dello degli delle nel nella alla gli per nostro nostra sono og til vores pa och till'.split(' '))
/**
 * The language somebody is answered in: one of ours, English where theirs is none. langOf says which of our languages a page is laid out in, and
 * reads "Un volantino per la vendita di torte" as Spanish by two of its words; a page may be, but nobody is answered in a neighbor's language.
 */
export function spokenTo(text) {
  const lang = langOf(text) ?? 'en', tongue = tongueOf(text)?.id
  // ("biglietto da visita" has the "da" of Portuguese in it)
  if (tongue && !LANGS.includes(tongue)) return 'en'
  if (!['es', 'pt', 'fr'].includes(lang) || tongue === lang) return lang
  const all = plain(text).match(/\p{L}+/gu) ?? [], its = new Set(LANG_WORDS[lang].split(' ').map(plain))
  return all.filter((word) => NEIGHBORS.has(word)).length > all.filter((word) => its.has(word) && !SHARED.has(word)).length ? 'en' : lang
}
