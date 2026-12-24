// Which picture search this server uses. Google's Custom Search JSON API, the one before, ends on 2027-01-01 ("Existing
// Custom Search JSON API customers have until January 1, 2027 to transition": developers.google.com/custom-search/v1/overview),
// so a server with its keys keeps using it until then and the open collections (search.mjs) from then on, with nothing to
// change. A server with no keys uses the open collections now. All of that where the museums' pictures are on, which is a part
// of the design studio (imports/api/common/design/parts.mjs): off, as they are by default, a search is Google's alone.
//
//   settings.pictureSearch.source   'auto' (the default, as above), 'open' (the collections now), or 'off'
//   settings.pictureSearch.openverse { clientId, clientSecret }   this server's own free Openverse application: adds photographs
//   settings.pictureSearch.studentsAndAgents   true lets these use the open collections too, under the strict rules of safety.mjs
//                                   (careful): student accounts, agents, notes an agent illustrates by itself, and presentations.
//                                   Off by default: a student's search, an agent's note and a presentation then do what they did
//                                   in 2.70.1 (Google while this server has its keys and it lasts, else nothing), and an agent on
//                                   the API or a student has no pictures.search.
//   settings.pictureSearch.contact  an address the Art Institute of Chicago may write to about this server's requests (an email or a
//                                   page); without it, Slatebox's own public one (PROJECT_CONTACT)
//   SLATEBOX_PICTURE_SEARCH=on|off  the operator's switch in the container; off is final
import { isStudentAnywhere } from '../../imports/api/common/classroom.mjs'

export const GOOGLE_PICTURES_END = Date.UTC(2027, 0, 1)

const filled = (value) => typeof value === 'string' && value.trim() !== ''

/** 'google', 'open' or 'off'. */
export function pictureSource({ settings, env = {}, googleKeys, now = Date.now() }) {
  if (String(env.SLATEBOX_PICTURE_SEARCH ?? '').trim().toLowerCase() === 'off') return 'off'
  const said = settings?.pictureSearch?.source
  if (said === 'off') return 'off'
  if (said === 'open' || now >= GOOGLE_PICTURES_END) return 'open'
  return filled(googleKeys?.apiKey) && filled(googleKeys?.engineKey) ? 'google' : 'open'
}

/** Whether the open collections may answer students, agents and presentations at all: only on the operator's word, true itself. */
export const carefulPictures = (settings) => settings?.pictureSearch?.studentsAndAgents === true

/**
 * Whether this account is one of those: a student account, and a person who joined a class with an account of their own.
 * Their open pictures, where they are on, are only those that safety.mjs lets through with care (careful).
 */
export const pictureCareFor = isStudentAnywhere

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
