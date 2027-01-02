// A design asked for by its name and nothing else ("birthday invitation", "make me a flyer", "Visitenkarte"). There is nothing in it for an agent
// to read, so nobody is asked and nobody pays: the page comes at once, and every part only they can fill says what goes there. Pure.
import { sample } from '../../../imports/api/common/design/samples.mjs'
import { OURS } from '../../../imports/api/common/design/lang.mjs'
import { tongueOf } from '../../../imports/api/common/make/read.mjs'
import { unasked } from './kinds.mjs'

// what a page says at the top when nobody has said anything yet: in en, es, pt, fr, de, never the name of the paper ("Event flyer")
const AT = ['en', 'es', 'pt', 'fr', 'de']
const INVITED = ['You’re invited', 'Te invitamos', 'Convite para você', 'Vous êtes invités', 'Du bist eingeladen']
const SAYS = {
  'birthday-invitation': ['Birthday party', 'Fiesta de cumpleaños', 'Festa de aniversário', 'Fête d’anniversaire', 'Geburtstagsfeier'],
  'wedding-invitation': ['We’re getting married', 'Nos casamos', 'Vamos nos casar', 'Nous nous marions', 'Wir heiraten'],
  'baby-shower-invitation': ['Baby shower', 'Baby shower', 'Chá de bebê', 'Baby shower', 'Babyparty'],
  'party-invitation': INVITED,
}
// (a flyer or a post is about something, and only they know what)
const ASKS = { 'event-flyer': 'event', poster: 'event', 'social-post': 'news', 'social-story': 'news' }
// (these say it by themselves: "Thank you", "Certificate of Achievement", the name of the place)
const ITSELF = new Set(['save-the-date', 'business-card', 'thank-you-card', 'birthday-card', 'holiday-card', 'greeting-card', 'certificate', 'newsletter', 'menu'])

const SMALL = /(?<![\p{L}\p{N}])(?:an?|the|my|our|us|some|new|one|please|pls|thanks|social|una?|unas?|mi|uma?|meu|minha|une|mon|ma|eine?n?|meine?n?|por favor|bitte|s'il (?:te|vous) plait)(?![\p{L}\p{N}])/gu
const nothingBut = (words) => !/[\p{L}\p{N}]/u.test(unasked(String(words ?? '').replace(OURS, '')).replace(SMALL, ' '))

/** The design with its page's words, all of them stand-ins, when they gave its name alone; or as it is. */
export function bareIn(design, served) {
  const { kind, lang } = served ?? {}, { id } = kind ?? {}
  if (!id || design.ready || design.again || design.card || design.photo || design.seen?.length || design.pieces || design.colors?.length || `${design.before ?? ''}${design.known ?? ''}`.trim()) return design
  if (!(SAYS[id] || ASKS[id] || ITSELF.has(id)) || !nothingBut(design.words)) return design
  // ("volantino": we have no Italian stand-ins, so the agent writes them)
  const tongue = tongueOf(design.words)?.id
  if (tongue && !AT.includes(tongue)) return design
  const title = SAYS[id] ? SAYS[id][Math.max(0, AT.indexOf(lang))] : ASKS[id] ? sample(ASKS[id], lang) : null
  return { ...design, ready: { content: title ? { title } : {}, lang, by: 'bare', left: [] } }
}
