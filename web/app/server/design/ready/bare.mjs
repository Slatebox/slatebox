// A design asked for by its name and nothing else ("birthday invitation", "make me a flyer", "Visitenkarte"). There is nothing in it for an agent
// to read, so nobody is asked and nobody pays: the page comes at once, and every part only they can fill says what goes there. Pure.
import { sample } from '../../../imports/api/common/design/samples.mjs'
import { OURS } from '../../../imports/api/common/design/lang.mjs'
import { italianName, unasked } from './kinds.mjs'

// what a page says at the top when nobody has said anything yet: in en, es, pt, fr, de, it, never the name of the paper ("Event flyer")
const AT = ['en', 'es', 'pt', 'fr', 'de', 'it']
const INVITED = ['You’re invited', 'Te invitamos', 'Convite para você', 'Vous êtes invités', 'Du bist eingeladen', 'Siete invitati']
const SAYS = {
  'birthday-invitation': ['Birthday party', 'Fiesta de cumpleaños', 'Festa de aniversário', 'Fête d’anniversaire', 'Geburtstagsfeier', 'Festa di compleanno'],
  'wedding-invitation': ['We’re getting married', 'Nos casamos', 'Vamos nos casar', 'Nous nous marions', 'Wir heiraten', 'Ci sposiamo'],
  'baby-shower-invitation': ['Baby shower', 'Baby shower', 'Chá de bebê', 'Baby shower', 'Babyparty', 'Baby shower'],
  'party-invitation': INVITED,
}
// (a flyer or a post is about something, and only they know what)
const ASKS = { 'event-flyer': 'event', poster: 'event', 'social-post': 'news', 'social-story': 'news' }
// (these say it by themselves: "Thank you", "Certificate of Achievement", the name of the place)
const ITSELF = new Set(['save-the-date', 'business-card', 'thank-you-card', 'birthday-card', 'holiday-card', 'greeting-card', 'certificate', 'newsletter', 'menu'])

const SMALL = /(?<![\p{L}\p{N}])(?:an?|the|my|our|us|some|new|one|please|pls|thanks|social|una?|unas?|mi|uma?|meu|minha|une|mon|ma|eine?n?|meine?n?|por favor|bitte|s'il (?:te|vous) plait)(?![\p{L}\p{N}])/gu
const nothingBut = (words) => Boolean(italianName(words)) || !/[\p{L}\p{N}]/u.test(unasked(String(words ?? '').replace(OURS, '')).replace(SMALL, ' '))

/** Whether a design is its kind's name and nothing else: no file, no note on the slate, nothing said before. id: the kind's. */
export const isBare = (design, id) => Boolean(SAYS[id] || ASKS[id] || ITSELF.has(id)) && !(design.ready || design.again || design.card || design.photo || design.seen?.length || design.pieces || design.colors?.length || `${design.before ?? ''}${design.known ?? ''}`.trim()) && nothingBut(design.words)

/** The design with its page's words, all of them stand-ins, when they gave its name alone; or as it is. */
export function bareIn(design, served) {
  const { kind, lang } = served ?? {}, { id } = kind ?? {}
  if (!id || !isBare(design, id)) return design
  const title = SAYS[id] ? SAYS[id][Math.max(0, AT.indexOf(lang))] : ASKS[id] ? sample(ASKS[id], lang) : null
  return { ...design, ready: { content: { ...(title && { title }), ...(lang === 'it' && { tongue: 'it' }) }, lang, by: 'bare', left: [] } }
}
