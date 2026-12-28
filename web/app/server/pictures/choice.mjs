// Which picture search this server uses. Google's Custom Search JSON API, the one before, ends on 2027-01-01 ("Existing
// Custom Search JSON API customers have until January 1, 2027 to transition": developers.google.com/custom-search/v1/overview),
// so a server with its keys uses it until then, and the open collections (search.mjs) from then on where they are turned on.
// Nothing here is on by itself: with neither switch a server does what it did before the collections (Google while it has the keys
// and Google answers, else no picture search).
//
//   settings.pictureSearch.museums  true: the open collections (three museums, and Openverse where it is set up). In the picture panel and
//                                   the chat, beside Google while it lasts and alone after it; and a few for the drawings and the
//                                   presentations a registered person who is no student makes in the app
//                                   Known limit: the words for those are the thing a note shows, never a name (safety.mjs mayGoOutUnasked), but a
//                                   surname alone ("lopez") or a first name that is on no list looks like any other word, and goes out
//   settings.pictureSearch.wikipedia   true: those drawings and presentations have the first picture of the thing's own Wikipedia
//                                   article, before the museums' (articles.mjs). A switch of its own
//   settings.pictureSearch.presentations   true lets a presentation nobody asked pictures for have some from these collections too. Off by
//                                   default: a presentation then has them only where the words of whoever wants it ask for pictures
//                                   (methods/deck-pictures-asked.mjs), or a person presses for another picture
//   settings.pictureSearch.source   'auto' (the default, as above), 'open' (the collections now, Google never), or 'off'
//   settings.pictureSearch.openverse { clientId, clientSecret }   this server's own free Openverse application: adds photographs
//   settings.pictureSearch.studentsAndAgents   true lets these use the open collections too, under the strict rules of safety.mjs
//                                   (careful): agents, notes an agent illustrates by itself, and presentations made for them. Off by
//                                   default, and only where the collections are on. (Student accounts have no picture search at all,
//                                   whatever this says: classroom/outside-search.mjs.)
//   settings.pictureSearch.contact  an address the Art Institute of Chicago may write to about this server's requests (an email or a
//                                   page); without it, Slatebox's own public one (PROJECT_CONTACT)
//   SLATEBOX_PICTURE_SEARCH=on|off  the operator's switch in the container: on is `museums`, off is final
import { museumPicturesOn } from '../../imports/api/common/design/parts.mjs'

export const GOOGLE_PICTURES_END = Date.UTC(2027, 0, 1)
/** What Google is asked for where nobody looks at the picture first (a drawing, a presentation): pictures in the public domain alone.
 *  Its answer names no maker and no license, so one that asks for either could not be given it. */
export const PUBLIC_DOMAIN_ONLY = '&rights=cc_publicdomain'

const filled = (value) => typeof value === 'string' && value.trim() !== ''

const switched = (env) => String(env?.SLATEBOX_PICTURE_SEARCH ?? '').trim().toLowerCase()

/** What the operator turned on: { off, museums, wikipedia, agents, presentations }. off wins; the last two only where a collection is on. */
export function pictureSwitches({ settings, env = {} }) {
  const said = settings?.pictureSearch
  const off = switched(env) === 'off' || said?.source === 'off'
  const museums = museumPicturesOn(env, settings)
  const wikipedia = !off && said?.wikipedia === true
  return { off, museums, wikipedia, agents: museums && said?.studentsAndAgents === true, presentations: (museums || wikipedia) && said?.presentations === true }
}

/** What a search a person types goes to: 'google', 'open' or 'off'. */
export function pictureSource({ settings, env = {}, googleKeys, now = Date.now() }) {
  const { off, museums } = pictureSwitches({ settings, env })
  if (off) return 'off'
  if (settings?.pictureSearch?.source !== 'open' && now < GOOGLE_PICTURES_END && filled(googleKeys?.apiKey) && filled(googleKeys?.engineKey)) return 'google'
  return museums ? 'open' : 'off'
}

/** This server's Openverse application, or null. */
export function openverseKeys(settings) {
  const keys = settings?.pictureSearch?.openverse
  return filled(keys?.clientId) && filled(keys?.clientSecret) ? { clientId: keys.clientId.trim(), clientSecret: keys.clientSecret.trim() } : null
}

/** Slatebox's public address, for a server whose operator gave none: whoever answers can say what this search is and does. */
export const PROJECT_CONTACT = 'info@slatebox.com'

/** The address the operator gave for the collections to write to, or null. One line of plain characters: it goes into a request header. */
export function pictureContact(settings) {
  const contact = settings?.pictureSearch?.contact
  return typeof contact === 'string' && /^[\x21-\x7e]{3,200}$/.test(contact.trim()) ? contact.trim() : null
}
