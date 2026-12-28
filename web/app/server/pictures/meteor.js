// The open picture search (search.mjs) as this server runs it: its settings, the guarded fetch every address goes
// through, the small pictures made here, and a picked picture kept in the app's one file store as the person's upload.
import { createHash } from 'node:crypto'
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { FetchRefused, IMAGE_TYPES, safeFetch } from '../common/safe-fetch.mjs'
import { cleanPhoto } from '../common/photo-clean.mjs'
import { drawPicture } from '../common/picture-worker.mjs'
import { isRasterImage } from '../common/upload-kinds.mjs'
import { deleteStoredFile, newUploadKey, storeFile, storedFileBase } from '../common/fileStore'
import { createWindowQuota } from '../actions/rate-limit.mjs'
import { withFileCredit } from './file-credit.mjs'
import { PROJECT_CONTACT, openverseKeys, pictureContact, pictureSwitches } from './choice.mjs'
import { PictureRefused, createPictureSearch } from './search.mjs'

// Who is asking, as the sources like to know: the product and where to read about it. Never the server or the person.
const USER_AGENT = 'Slatebox picture search (+https://slatebox.com)'
// The Art Institute asks for the project's name and an address to write to, in a header of its own
// (api.artic.edu/docs, Authentication). settings.pictureSearch.contact is the operator's; without it, Slatebox's own public one.
const aicHeaders = () => ({ 'AIC-User-Agent': `Slatebox (${pictureContact(Meteor.settings) ?? PROJECT_CONTACT})` })
// The minute's requests to each source, all this app's processes together: they may share one address outside.
const quota = createWindowQuota({ collection: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('apiRateWindows') })
// Copies a person may have made in a day: picked by hand, found for their drawings and presentations, or "another picture", all together.
const COPIES_A_DAY = 60
const DAY = 24 * 60 * 60
const copiesOf = (userId) => `pictures:copies:${userId}`

// What Openverse and The Met answered, for ten minutes and for all processes: the same words are not asked for again; and for a day, which
// words The Met has nothing for in the singular. The words are
// kept as a hash, and nothing says who searched. (Removed by their expiresAt index: server/indexes/sweeps.mjs.)
const ANSWERS_MS = 10 * 60 * 1000
const kept = MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('pictureAnswers')
const answerId = (key) => createHash('sha256').update(key).digest('hex')
const memory = {
  async get(key) {
    const row = await kept.findOne({ _id: answerId(key), expiresAt: { $gt: new Date() } }, { maxTimeMS: 500 })
    return row ? JSON.parse(row.records) : null
  },
  set: (key, records, ms = ANSWERS_MS) => kept.updateOne({ _id: answerId(key) }, { $set: { records: JSON.stringify(records), expiresAt: new Date(Date.now() + ms) } }, { upsert: true }),
}

async function shrink(bytes, side, { who, withinMs } = {}) {
  if (!isRasterImage(bytes)) throw new FetchRefused('That is not a picture.')
  // (its own error says nothing about the host the picture came from)
  const { data } = await drawPicture(bytes, { who, waitMs: withinMs, upright: true, maxSide: side, as: 'webp', options: { quality: 72 } }).catch((error) => { throw new FetchRefused(error.message) })
  return `data:image/webp;base64,${data.toString('base64')}`
}

// Openverse gives a token for its client id and secret by POST. A fixed address, never a redirect.
async function openverseToken({ clientId, clientSecret }, { signal } = {}) {
  const answer = await fetch('https://api.openverse.org/v1/auth_tokens/token/', {
    method: 'POST', redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(6000), ...(signal ? [signal] : [])]), headers: { 'user-agent': USER_AGENT },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }),
  })
  if (!answer.ok) throw new FetchRefused(`Openverse answered ${answer.status}.`, answer.status)
  const { access_token: token, expires_in: expiresIn } = await answer.json()
  if (typeof token !== 'string' || !token) throw new FetchRefused('Openverse gave no token.')
  return { token, expiresIn }
}

export const openPictures = createPictureSearch({
  fetch: (url, { key, hosts, bearer, maxBytes, timeoutMs, accept, signal }) => safeFetch(url, {
    ...(hosts && { allowHosts: hosts }), bearer, maxBytes, timeoutMs, accept, signal, userAgent: USER_AGENT, ...(key === 'aic' && { headers: aicHeaders() }),
    contentTypes: accept === 'application/json' ? ['application/json'] : IMAGE_TYPES,
  }),
  shrink,
  clean: async (bytes, credit, { who } = {}) => withFileCredit(await cleanPhoto(bytes, { who }), credit),
  // no answer from the database is no reason to stop: this process still keeps to its own share
  share: (key, count) => quota.take(`pictures:${key}`, [{ count, seconds: 60 }]).then(({ allowed }) => allowed, () => true),
  used: (key) => quota.count(`pictures:${key}`, 60),
  memory,
  openverse: () => openverseKeys(Meteor.settings),
  articles: () => pictureSwitches({ settings: Meteor.settings, env: process.env }).wikipedia,
  openverseToken,
  log: (message) => console.warn(message),
})

/** How many this person may still have today. Counted in the database, for all of this app's processes; without its answer, none. */
export const copiesLeft = (userId) => quota.count(copiesOf(userId), DAY).then((count) => Math.max(0, COPIES_A_DAY - count), () => 0)

/** An address a note and a background may show: https as it is, else this server's own path. */
function shownAddress(url) {
  if (/^https:\/\//.test(url)) return url
  try { return new URL(url).pathname } catch { return url }
}

/** The picture an id names, copied into the file store as this person's upload: { key, url, width, height, credit }.
 *  careful: only one its collection's labels vouch for (safety.mjs). One that could not be copied is not counted. */
export async function keepPicture({ userId, id, dryRun = false, careful = false, withinMs, name }) {
  const { allowed } = await quota.take(copiesOf(userId), [{ count: COPIES_A_DAY, seconds: DAY }]).catch(() => ({ allowed: false }))
  if (!allowed) throw new PictureRefused('too-many', 'You have added all the found pictures you can today. Try again tomorrow, or upload one.')
  const taken = await openPictures.take(id, { careful, withinMs, who: userId }).catch(async (error) => { await quota.giveBack(copiesOf(userId), DAY); throw error })
  const key = name ? name(taken.ext) : newUploadKey(userId, taken.ext)
  const url = dryRun ? `${storedFileBase()}/${key}` : await storeFile({ body: taken.bytes, key, contentType: taken.type })
  return { key, url: shownAddress(url), stored: url, width: taken.width, height: taken.height, credit: taken.credit }
}

export const dropPicture = (key) => deleteStoredFile(key)
