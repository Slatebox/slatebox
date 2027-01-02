// The names of a design that say what it is and nothing else, by kind and language. Only these by themselves are a page with no agent asked
// (bare.mjs). A name that says more ("get well card", "missing cat poster", "50th birthday invitation", "Trauerkarte") stands in no row: its word
// belongs on the page, and the agent reads it. A name two languages share is under the first one. Pure.
import { OURS, plain } from '../../../imports/api/common/design/lang.mjs'

export const PLAIN = Object.freeze({
  'event-flyer': { en: ['flyer', 'flier', 'event flyer', 'leaflet'], es: ['volante', 'folleto'], pt: ['panfleto', 'folheto'], fr: ['prospectus', 'tract'], de: ['Flugblatt', 'Handzettel'], it: ['volantino'] },
  poster: { en: ['poster', 'event poster'], es: ['póster', 'cartel', 'afiche'], pt: ['pôster', 'cartaz'], fr: ['affiche'], de: ['Plakat', 'Aushang'], it: ['locandina', 'manifesto'] },
  'social-post': { en: ['post', 'social post', 'social media post', 'Instagram post', 'insta post', 'Facebook post'], es: ['publicación', 'publicación de Instagram', 'publicación para Instagram'], pt: ['publicação', 'post para Instagram', 'publicação para Instagram'], fr: ['post Instagram', 'publication Instagram'], de: ['Instagram-Beitrag'] },
  'social-story': { en: ['story', 'social story', 'Instagram story', 'Facebook story'], es: ['historia de Instagram', 'historia para Instagram'], pt: ['stories para Instagram', 'story para Instagram'], fr: ['story Instagram'] },
  'save-the-date': { en: ['save the date', 'save the date card'], es: ['reserva la fecha', 'aparta la fecha'], pt: ['reserve a data'], fr: ['réservez la date'] },
  'business-card': { en: ['business card', 'visiting card', 'calling card'], es: ['tarjeta de presentación', 'tarjeta de visita', 'tarjeta personal'], pt: ['cartão de visita'], fr: ['carte de visite', 'carte professionnelle'], de: ['Visitenkarte'], it: ['biglietto da visita'] },
  'thank-you-card': { en: ['thank you card'], es: ['tarjeta de agradecimiento'], pt: ['cartão de agradecimento'], fr: ['carte de remerciement'], de: ['Dankeskarte'], it: ['biglietto di ringraziamento'] },
  'birthday-card': { en: ['birthday card'], es: ['tarjeta de cumpleaños'], pt: ['cartão de aniversário'], fr: ['carte d’anniversaire', 'carte anniversaire'], de: ['Geburtstagskarte'], it: ['biglietto di compleanno'] },
  'holiday-card': { en: ['holiday card'] },
  'greeting-card': { en: ['card', 'greeting card'], de: ['Grußkarte'] },
  certificate: { en: ['certificate', 'certificate of achievement', 'certificate of appreciation', 'certificate of completion', 'certificate of participation'], es: ['certificado', 'certificado de reconocimiento', 'certificado de agradecimiento', 'certificado de participación', 'certificado de finalización'], pt: ['certificado de reconhecimento', 'certificado de agradecimento', 'certificado de participação', 'certificado de conclusão'], fr: ['certificat', 'certificat de participation', 'certificat de mérite'], de: ['Urkunde', 'Ehrenurkunde', 'Teilnahmeurkunde'], it: ['attestato', 'certificato', 'attestato di merito'] },
  newsletter: { en: ['newsletter', 'news letter'], es: ['boletín', 'boletín informativo'], pt: ['boletim', 'boletim informativo'], fr: ['bulletin', 'lettre d’information'], de: ['Rundbrief'] },
  menu: { en: ['menu', 'restaurant menu'], es: ['menú', 'menú de restaurante'], pt: ['cardápio', 'cardápio de restaurante'], fr: ['carte de restaurant'], de: ['Speisekarte', 'Menükarte'], it: ['menù'] },
  'birthday-invitation': { en: ['birthday invitation', 'birthday invite', 'bday invite', 'birthday party invitation', 'birthday party invite', 'invitation for a birthday'], es: ['invitación de cumpleaños', 'invitación a cumpleaños'], pt: ['convite de aniversário'], fr: ['invitation d’anniversaire', 'invitation anniversaire'], de: ['Geburtstagseinladung', 'Einladung zum Geburtstag'], it: ['invito di compleanno', 'invito compleanno'] },
  'wedding-invitation': { en: ['wedding invitation', 'wedding invite'], es: ['invitación de boda'], pt: ['convite de casamento'], fr: ['faire-part de mariage', 'invitation de mariage', 'invitation mariage'], de: ['Hochzeitseinladung', 'Einladung zur Hochzeit'], it: ['invito di matrimonio', 'partecipazione di nozze'] },
  'baby-shower-invitation': { en: ['baby shower invitation', 'baby shower invite'], es: ['invitación de baby shower', 'invitación a baby shower'], pt: ['convite de chá de bebê'] },
  'party-invitation': { en: ['invitation', 'invite', 'party invitation', 'party invite'], es: ['invitación', 'invitación a fiesta', 'invitación de fiesta'], pt: ['convite', 'convite de festa'], de: ['Einladung', 'Einladung zur Party', 'Partyeinladung'], it: ['invito', 'invito a una festa'] },
})

const flat = (text) => plain(text).replace(/-/g, ' ').replace(/ +/g, ' ').trim(), typed = (text) => String(text).toLowerCase().normalize('NFC').replace(/[’‘`´]/g, "'").replace(/-/g, ' ')
// name → [{ id, lang, as }]: "menu", "menú" and "menù" are one without their accents
const BY = new Map()
for (const [id, names] of Object.entries(PLAIN)) for (const [lang, all] of Object.entries(names)) for (const name of all) BY.set(flat(name), [...(BY.get(flat(name)) ?? []), { id, lang, as: typed(name) }])

// how one asks for a thing, in any of them, one word or two at a time
const ASKING = new RegExp(`^(?:j'ai besoin d'|(?:${[
  "please|pls|hi|hello|can you|could you|would you|help me|i need|i want|i would like|i'd like|we need|we want|make|create|design|draw|build|do|give|get|me|us|an?|the|my|our|some|new|one|simple",
  'por favor|hola|puedes|necesito|necesitamos|quiero|quisiera|haz|hazme|haznos|crea|creame|disena|disename|dame|hacer|hacerme|una?|mi|nuestr[oa]',
  'preciso de|precisamos de|quero|queria|faca|faz|crie|cria|uma?|meu|minha|nossa|nosso',
  "s'il (?:te|vous) plait|bonjour|je veux|je voudrais|j'ai besoin de|il me faut|fais|faites|moi|cree|creez|une?|mon|ma|notre",
  'bitte|hallo|ich brauche|wir brauchen|ich mochte|ich will|mache?|erstelle?|gestalte|mir|uns|eine?n?|meine?n?|unsere?n?',
  'per favore|ciao|fammi|facci|creami|fai|prepara|preparami|disegna|disegnami|vorrei|voglio|mi serve|ho bisogno di|uno|il|la|lo',
].join('|')})(?=[ ,:!]|$))[ ,:!]*`)
const POLITE = /[ ,]+(?:please|pls|thanks|thank you|por favor|gracias|obrigad[oa]|s'il (?:te|vous) plait|merci|bitte|danke|per favore|grazie)$/
/** What some words name when they are a plain name and how one asks for it, and nothing more: { id, lang }, or null. */
export function plainName(words) {
  const said = String(words ?? '').replace(OURS, '').trim()
  if (!said || said.length > 120 || /[\p{Extended_Pictographic}\n]/u.test(said)) return null
  let rest = flat(said.replace(/[.!?\s]+$/, ''))
  for (let one = rest.replace(POLITE, ''); one !== rest; one = rest.replace(POLITE, '')) rest = one
  for (let left = 12; left > 0 && !BY.has(rest); left -= 1) { const next = rest.replace(ASKING, ''); if (next === rest) return null; rest = next }
  const all = BY.get(rest)
  if (!all) return null
  const own = typed(said), { id, lang } = all.find(({ as }) => own.includes(as)) ?? all[0]
  return { id, lang }
}
