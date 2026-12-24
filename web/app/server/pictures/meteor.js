// The open picture search (search.mjs) as this server runs it: its settings, the guarded fetch every address goes
// through, the small pictures made here, and a picked picture kept in the app's one file store as the person's upload.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { FetchRefused, IMAGE_TYPES, safeFetch } from '../common/safe-fetch.mjs'
import { cleanPhoto } from '../common/photo-clean.mjs'
import { drawPicture } from '../common/picture-worker.mjs'
import { isRasterImage } from '../common/upload-kinds.mjs'
import { deleteStoredFile, newUploadKey, storeFile, storedFileBase } from '../common/fileStore'
import { createWindowQuota } from '../actions/rate-limit.mjs'
import { createHourlyLimit } from '../media/media-lookup.mjs'
import { withFileCredit } from './file-credit.mjs'
import { PROJECT_CONTACT, openverseKeys, pictureContact } from './choice.mjs'
import { PictureRefused, createPictureSearch } from './search.mjs'

// Who is asking, as the sources like to know: the product and where to read about it. Never the server or the person.
const USER_AGENT = 'Slatebox picture search (+https://slatebox.com)'
// The Art Institute asks for the project's name and an address to write to, in a header of its own
// (api.artic.edu/docs, Authentication). settings.pictureSearch.contact is the operator's; without it, Slatebox's own public one.
const aicHeaders = () => ({ 'AIC-User-Agent': `Slatebox (${pictureContact(Meteor.settings) ?? PROJECT_CONTACT})` })
// The minute's requests to each source, all this app's processes together: they may share one address outside.
const quota = createWindowQuota({ collection: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('apiRateWindows') })
const PICKS_PER_HOUR = 60

async function shrink(bytes, side, { who, withinMs } = {}) {
  if (!isRasterImage(bytes)) throw new FetchRefused('That is not a picture.')
  // (its own error says nothing about the host the picture came from)
  const { data } = await drawPicture(bytes, { who, waitMs: withinMs, upright: true, maxSide: side, as: 'webp', options: { quality: 72 } }).catch((error) => { throw new FetchRefused(error.message) })
  return `data:image/webp;base64,${data.toString('base64')}`
}

// Openverse gives a token for its client id and secret by POST. A fixed address, never a redirect.
async function openverseToken({ clientId, clientSecret }) {
  const answer = await fetch('https://api.openverse.org/v1/auth_tokens/token/', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000), headers: { 'user-agent': USER_AGENT },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }),
  })
  if (!answer.ok) throw new FetchRefused(`Openverse answered ${answer.status}.`, answer.status)
  const { access_token: token, expires_in: expiresIn } = await answer.json()
  if (typeof token !== 'string' || !token) throw new FetchRefused('Openverse gave no token.')
  return { token, expiresIn }
}

export const openPictures = createPictureSearch({
  fetch: (url, { key, hosts, bearer, maxBytes, timeoutMs, accept }) => safeFetch(url, {
    ...(hosts && { allowHosts: hosts }), bearer, maxBytes, timeoutMs, accept, userAgent: USER_AGENT, ...(key === 'aic' && { headers: aicHeaders() }),
    contentTypes: accept === 'application/json' ? ['application/json'] : IMAGE_TYPES,
  }),
  shrink,
  clean: async (bytes, credit, { who } = {}) => withFileCredit(await cleanPhoto(bytes, { who }), credit),
  // no answer from the database is no reason to stop: this process still keeps to its own share
  share: (key, count) => quota.take(`pictures:${key}`, [{ count, seconds: 60 }]).then(({ allowed }) => allowed, () => true),
  openverse: () => openverseKeys(Meteor.settings),
  openverseToken,
  log: (message) => console.warn(message),
})

const picks = createHourlyLimit({ perHour: PICKS_PER_HOUR })

/** An address a note and a background may show: https as it is, else this server's own path. */
function shownAddress(url) {
  if (/^https:\/\//.test(url)) return url
  try { return new URL(url).pathname } catch { return url }
}

/** The picture an id names, copied into the file store as this person's upload: { key, url, width, height, credit }.
 *  careful: only one its collection's labels vouch for (safety.mjs). limited: whether it counts against a person's picks. */
export async function keepPicture({ userId, id, dryRun = false, careful = false, limited = true, withinMs, name }) {
  if (limited && !picks.take(userId)) throw new PictureRefused('too-many', 'That is a lot of pictures in an hour. Try again later.')
  const taken = await openPictures.take(id, { careful, withinMs, who: userId })
  const key = name ? name(taken.ext) : newUploadKey(userId, taken.ext)
  const url = dryRun ? `${storedFileBase()}/${key}` : await storeFile({ body: taken.bytes, key, contentType: taken.type })
  return { key, url: shownAddress(url), stored: url, width: taken.width, height: taken.height, credit: taken.credit }
}

export const dropPicture = (key) => deleteStoredFile(key)
