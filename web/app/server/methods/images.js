/* eslint-disable arrow-body-style */
// methods
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
// import fs from 'fs' // Removed unused import
// import { SVGPathData } from 'svg-pathdata' // Removed unused import
// import { optimize } from 'svgo' // Removed unused import
// import dbscan from '@cdxoo/dbscan' // Removed unused import
import fetch from 'node-fetch'
import CONSTANTS from '../../imports/api/common/constants'
import { check, Match } from 'meteor/check'
import { storeImage } from '../common/fileStore'
import { releaseUploads } from '../upload-removal'
import { uploadKeyOf } from '../sbImages'
import extractImagePalette from '../common/imagePalette.mjs'
import { renderSvgToPng } from '../common/render-svg.mjs'
import { groundDrawn } from '../common/svg-ground.mjs'
import { searchImagesForNote, PictureSearchRefused } from './note-image-search.mjs'
import { chargeMade, fixedUseOpen, proNeededHere, runAIAction } from '../metering/context.mjs'
import { workOnOpened } from '../teams/opens-meteor.js'
import { FIXED_PRICES } from '../metering/prices.mjs'
import { auxCredential } from './ai/ai-settings'
import { redactText } from '../exec/redact.mjs'
import { UNASKED_CLASS_WORDS, UNASKED_UNSURE_WORDS } from '../classroom/outside-search.mjs'
import { agentPicturesRefusal, pictureSearchRefusal, refuseAgentPictures, refusePictureSearch } from '../classroom/outside-search-meteor.js'
import { isStudentAnywhere } from '../../imports/api/common/classroom.mjs'
import { GOOGLE_PICTURES_END, PUBLIC_DOMAIN_ONLY, openverseKeys, pictureSource, pictureSwitches } from '../pictures/choice.mjs'
import { mayGoOutUnasked, unsafeSearch } from '../pictures/safety.mjs'
import { foldWords, searchWords, stem } from '../pictures/words.mjs'
import { copiesLeft, keepPicture, openPictures } from '../pictures/meteor.js'
import { ANSWERED, firstWithPictures } from '../pictures/race.mjs'
import { DECK_PICTURES_ACCOUNT, guestPictures } from '../../imports/api/common/picture-words.mjs'
import { NOT_OFFERED, PictureRefused, PicturesUnavailable, creditOf } from '../pictures/search.mjs'

const method = {}

// The picture search keys Google gave this server: an administrator's, sealed in AI control, else the settings file's.
async function googleKeys() {
  const fromApp = await auxCredential('google-cse')
  return fromApp ? { apiKey: fromApp.apiKey, engineKey: fromApp.model } : Meteor.settings.googleImageSearch
}

// 'google' while this server has Google's keys and Google still answers (until 2027-01-01), else 'open', or 'off'.
const pictureSourceNow = async () => pictureSource({ settings: Meteor.settings, env: process.env, googleKeys: await googleKeys() })

const SEARCH_OFF = 'Picture search is turned off on this server. Upload a picture instead.'
const NOT_SET_UP = 'Picture search is not set up on this server.'
const GOOGLE_ENDED = 'Finding a picture here is not possible any more. Upload a picture instead.'
// Google's answer counts for this long. The open collections are asked as well when it has not come after the shorter time, and
// whoever finds pictures first is shown (pictures/race.mjs).
const GOOGLE_MS = 6000
const MUSEUMS_AFTER_MS = 2500
// With nobody behind it Google has as long as it ever had.
const GOOGLE_ALONE_MS = 30_000
// A drawing or a presentation waits this long for its searches, at most two one after the other: Google's part, then the free ones.
const LOOKUPS_MS = 4000
const GOOGLE_PART_MS = 2000
const NOT_FOR_THEM = 'Finding free pictures is not turned on for agents on this server.'

// What the operator turned on (pictures/choice.mjs). With nothing on, everything here is as it was before the open collections.
const switches = () => pictureSwitches({ settings: Meteor.settings, env: process.env })
const carefulPicturesNow = () => switches().agents
/** Whether a registered person's own drawings and presentations may have a free picture on this server. */
export const freePicturesOn = () => { const { museums, wikipedia } = switches(); return museums || wikipedia }

/** What the agent says where only its own search is off and this person may search for themselves, or null. */
export async function searchYourselfWords(who) {
  const words = await agentPicturesRefusal(who)
  return [UNASKED_CLASS_WORDS, UNASKED_UNSURE_WORDS].includes(words) && !(await mayAsk(who.userId)).guest ? words : null
}

/** Whether a presentation's pictures come from the open collections (else from Google, as they did before them). */
export const openPicturesForDecks = () => carefulPicturesNow()
/** Whether a presentation nobody asked pictures for may have some from the open collections (pictureSearch.presentations). */
export const openPicturesUnasked = () => switches().presentations

/**
 * Every picture search on this server: the panel's, the chat's, an agent's, and the pictures a presentation or a drawing
 * asks for. Google while it lasts, and the open collections (server/pictures) where they are turned on: also when Google is slow or
 * fails, and alone once it ends. Answers in the one shape the callers read: { items: [{ link, title, displayLink, image: { width,
 * height, thumbnailLink, contextLink }, picture? }], queries: { nextPage }, notice? }. picture is the credit of a picture
 * from the open collections, its id what keepPicture takes. Counted like every picture search, once for each request.
 * strict: only pictures whose own words say the whole search; thumbnails: small pictures for a person to choose from;
 * open: only the open collections, also while Google still answers. careful: nobody looks at the picture
 * first. Off, as it is by default (pictures/choice.mjs `agents`), such a search is Google's alone, as it was in 2.70.1, and
 * ends with it; and where only the open collections would do (open), there is none. On, it is only pictures their collection's own
 * labels vouch for (pictures/safety.mjs), from the open collections on both sides of Google's end. filter: Google's own extra
 * parameters. withinMs: the most the search may take.
 * withoutOpen: never the open collections (a presentation nobody asked pictures for): Google's alone, as with nothing turned on.
 * Every refusal is a Meteor.Error with words for the person.
 */
export async function searchPictures(opts) {
  const query = String(opts?.query ?? '').trim().slice(0, 200)
  if (!query) return null
  const careful = opts?.careful === true
  let source = await pictureSourceNow()
  if (careful && (opts?.withoutOpen === true || !carefulPicturesNow()) && source !== 'off') {
    if (opts?.open === true) throw new Meteor.Error('not-configured', NOT_FOR_THEM)
    // (nobody looks at it first: never one whose license asks for a name Google does not give)
    return searchGoogleImages({ ...opts, filter: opts.filter || PUBLIC_DOMAIN_ONLY })
  }
  const { museums: museumsOn } = switches()
  // the collections are not turned on: Google's search, as it always was
  if (!museumsOn) {
    if (source === 'off' || opts?.open === true) throw new Meteor.Error('not-configured', source === 'off' && switches().off ? SEARCH_OFF : NOT_SET_UP)
    return searchGoogleImages({ ...opts, query })
  }
  if (unsafeSearch(query)) throw new Meteor.Error('invalid', NOT_OFFERED)
  // the chat and the API take only pictures with an id and a license (pictures.search)
  if ((opts?.open === true || careful) && source === 'google') source = 'open'
  const limit = Math.min(Math.max(Number(opts?.limit) || 9, 1), 10)
  const page = Math.min(Math.max(Number(opts?.page) || 0, 0), 9)
  // counted once something was found, once for the whole search however many were asked, and not where nobody was (asked: false: the
  // answers were here); the collections bill nobody
  const counted = { ref: `search_${Random.id()}`, kind: 'imageSearch', costMicros: FIXED_PRICES.imageSearch, model: 'open-pictures' }
  const museums = (signal) => inWords(() => openPictures.search({
    signal, query, page, limit, careful, strict: opts?.strict === true, thumbnails: opts?.thumbnails === true, who: opts?.who, ...(opts?.withinMs && { withinMs: opts.withinMs }),
  })).then((found) => ({ ...asItems(found), billed: false, ...(found.asked === false && { asked: false }) }))
  const ask = source !== 'google' ? async () => {
    const from = Date.now()
    let answer
    try { return (answer = await museums()) } finally {
      // (the same line as below, for a search that is the museums' alone)
      console.info(`Picture search: museums ${answer ? `${Date.now() - from} ms, shown: ${answer.items.length}` : `gave no answer in ${Date.now() - from} ms`}`)
    }
  } : async () => {
    // more of what is shown comes from where it came from: only a failure of Google's brings the collections in there
    const { from, answer, ms } = await firstWithPictures({
      first: (signal) => askGoogle(opts, { signal }), second: museums, hasPictures, firstMs: GOOGLE_MS, secondAfterMs: page ? GOOGLE_MS : MUSEUMS_AFTER_MS,
    })
    if (from === 'first') counted.model = 'google-cse'
    // how long each took, and never what was searched for
    console.info(`Picture search: Google ${ms.first === null ? 'did not answer in time' : `${ms.first} ms`}, museums ${ms.second === null ? 'gave no answer' : `${ms.second} ms`}, shown: ${from === 'first' ? 'Google' : 'museums'}`)
    // Google was asked, whoever answered
    return { ...answer, asked: true }
  }
  const { billed, asked, ...found } = await chargeMade(counted, ask, { usable: (answer) => hasPictures(answer) && answer.asked !== false })
  return found
}

const hasPictures = (found) => found?.items?.length > 0

// What the open collections found, in the shape of Google's answer.
function asItems({ records, more, notice }) {
  return { items: records.map(asItem), queries: { nextPage: more ? [{}] : [] }, ...(notice && { notice }) }
}

const asItem = (record) => ({
  link: record.image,
  title: record.title,
  displayLink: record.source,
  image: { width: record.width, height: record.height, thumbnailLink: record.small, contextLink: record.page },
  picture: creditOf(record),
})

// A drawing or a presentation that a registered person who is no student asks for in the app itself: its pictures come from the
// open collections, only what their labels vouch for (careful), and cost nobody anything. This holds also where those
// collections are off for agents (pictures/choice.mjs): it is the person who asks. Never for guests, students, a class's or a
// team's slate whose searches are off, the API or MCP.
const mayAsk = async (userId) => {
  const user = userId ? await Meteor.users.findOneAsync(userId, { fields: { isAnonymous: 1, 'classroom.student': 1, teams: 1 } }) : null
  return { guest: !user || Boolean(user.isAnonymous), student: isStudentAnywhere(user) }
}
export async function ownPicturesOpen({ userId, shareId }) {
  if (!freePicturesOn()) return false
  const { guest, student } = await mayAsk(userId)
  return !guest && !student && !(await agentPicturesRefusal({ userId, shareId }))
}
/** A guest who searches for a picture, or takes one: refused in the words the page says before they try. */
export const guestRefusal = async ({ deck = false } = {}) => new Meteor.Error('register', deck && freePicturesOn() ? DECK_PICTURES_ACCOUNT : guestPictures(await proNeededHere()))
/** Whether a guest would have pictures here with an account: a fact they may be told. */
export async function accountBringsPictures({ userId, shareId }) {
  if (!freePicturesOn()) return false
  return (await mayAsk(userId)).guest && !(await agentPicturesRefusal({ userId, shareId }))
}

/** Whether this person's own drawings and presentations still have Google's pictures first: on a server with Google's keys and no
 *  Openverse application, where the free ones are on behind it, for who has them today (their allowance or plan covers the search, counted as it always was). Where
 *  Google then refuses or finds nothing, the free collections answer (searchGoogleThenOwn). */
export async function googlePicturesFirst(who) {
  if (!freePicturesOn() || carefulPicturesNow() || openverseKeys(Meteor.settings) || await pictureSourceNow() !== 'google') return false
  return picturesOpen(who)
}
export async function searchGoogleThenOwn(opts) {
  const until = Date.now() + Math.min(opts.withinMs ?? LOOKUPS_MS, LOOKUPS_MS)
  if (!mayGoOutUnasked(opts.query)) return NONE()
  const found = await searchPictures({ ...opts, strict: true, careful: true, withinMs: Math.min(GOOGLE_PART_MS, until - Date.now()) }).catch((error) => {
    console.warn('Google gave no pictures, the free collections are asked:', error?.reason || error?.message)
    return null
  })
  return hasPictures(found) ? found : searchOwnPictures({ ...opts, withinMs: until - Date.now() })
}
const NONE = () => ({ items: [], queries: { nextPage: [] } })

/** The article pictures for all of a drawing's words, asked for in one go: what searchOwnPictures then finds answered already. */
export const articlePicturesFor = (queries, { withinMs = LOOKUPS_MS } = {}) => openPictures.articles(queries.map(ownWords), { withinMs })
const ownWords = (query) => String(query ?? '').trim().slice(0, 200)

/** Such a search, in the shape of searchPictures: the picture of the thing's own article first (pictures/articles.mjs), then the museums', only
 *  pictures whose own title names what was asked for. Each where it is turned on, asked side by side. Nothing is counted: they bill nobody.
 *  articles: the drawing's own request for them, on its way (articlePicturesFor). */
export async function searchOwnPictures({ query, limit = 5, page = 0, withinMs = LOOKUPS_MS, articles }) {
  const words = ownWords(query)
  if (!words || unsafeSearch(words) || !mayGoOutUnasked(words) || !(withinMs > 0)) return NONE()
  const { museums } = switches()
  const [found, shown] = await Promise.allSettled([
    page ? null : (articles ?? openPictures.articles([words], { withinMs })).then((all) => all.get(words)),
    museums ? inWords(() => openPictures.search({ query: words, page, limit: 10, careful: true, strict: true, thumbnails: false, withinMs })) : { records: [], more: false },
  ])
  const article = found.value ?? null
  if (shown.status === 'rejected' && !article) throw shown.reason
  // (nobody looks first, and a label names whatever is somewhere on a thing: a plate with a castle painted on it is a "Plate")
  const named = (shown.value?.records ?? []).filter(({ title }) => { const said = new Set(foldWords(title).split(' ').map(stem)); return searchWords(words).every((word) => said.has(word)) })
  return { items: [...(article ? [article] : []), ...named].slice(0, limit).map(asItem), queries: { nextPage: shown.value?.more ? [{}] : [] } }
}

const OWN_COPY_MS = 5000
/** One for a note of such a drawing, copied into the file store with its credit, or null: none that is sure, or no answer in time.
 *  used: the ids this drawing has already, so no picture comes twice. */
export async function ownPictureForNote({ query, userId, used = new Set(), withinMs, articles }) {
  const { items } = await searchOwnPictures({ query, limit: 3, withinMs, articles })
  const id = items.map((item) => item.picture.id).find((one) => !used.has(one))
  if (!id) return null
  used.add(id)
  const { url, width, height, credit } = await keepPicture({ userId, id, careful: true, withinMs: OWN_COPY_MS })
  return { url, width, height, credit }
}

/** One for a note where Google has its turn first (googlePicturesFirst) and the free ones the rest of the time. free(): whether this drawing
 *  may have one more of those. */
export async function googleOrOwnPictureForNote({ query, userId, used, free }) {
  const until = Date.now() + LOOKUPS_MS
  if (!mayGoOutUnasked(query)) return null
  const [first] = (await searchPictures({ query, limit: 1, page: 0, careful: true, withinMs: GOOGLE_PART_MS }).catch((error) => {
    console.warn('Google gave no picture, the free collections are asked:', error?.reason || error?.message)
    return null
  }))?.items ?? []
  if (first) return { url: first.link, width: first.image?.width, height: first.image?.height, credit: null }
  return free() ? ownPictureForNote({ query, userId, used, withinMs: until - Date.now() }) : null
}

// The open search's refusals as a method's: a plain error would reach the person as "Internal server error".
async function inWords(work) {
  try {
    return await work()
  } catch (err) {
    if (err instanceof PictureRefused) throw Object.assign(new Meteor.Error(err.code, err.message), { billed: false })
    if (err instanceof PicturesUnavailable) throw Object.assign(new Meteor.Error('search-failed', err.message), { billed: false })
    throw err
  }
}

/**
 * One picture for a note the agent makes, where nobody chooses. With the open collections on for agents: only one whose own words
 * say all that was asked for and whose collection's labels vouch for it (careful), copied into the file store, with its credit.
 * Off (the default): Google's first result in the public domain, linked. null when there is none (the note is made without a picture).
 */
export async function pictureForNote({ query, userId }) {
  if (!carefulPicturesNow()) {
    const [first] = (await searchPictures({ query, limit: 1, page: 0, careful: true }))?.items ?? []
    return first ? { url: first.link, width: first.image?.width, height: first.image?.height, credit: null } : null
  }
  const found = await searchPictures({ query, limit: 3, strict: true, careful: true })
  const [first] = found?.items ?? []
  if (!first) return null
  const { url, width, height, credit } = await keepPicture({ userId, id: first.picture.id, careful: true })
  return { url, width, height, credit }
}

// Google's Custom Search, server only, until Google ends it (pictures/choice.mjs). Each query is counted against the
// dollar allowance of the running action (it costs $0.005 past Google's free 100 a day). The keys are private settings,
// never sent to a browser.
export async function searchGoogleImages(opts) {
  if (!String(opts?.query ?? '')) return null
  // charged when it found something: a search that failed or found nothing costs the person nothing
  return chargeMade({ ref: `search_${Random.id()}`, kind: 'imageSearch', costMicros: FIXED_PRICES.imageSearch, model: 'google-cse' }, () => askGoogle(opts, { signal: AbortSignal.timeout(opts.withinMs && freePicturesOn() ? Math.min(opts.withinMs, GOOGLE_MS) : freePicturesOn() ? GOOGLE_MS : GOOGLE_ALONE_MS) }), { usable: hasPictures })
}

// The request itself, not counted: signal ends it.
async function askGoogle(opts, { signal }) {
  const query = String(opts?.query ?? '').slice(0, 200)
  // Extra Google parameters from server code only (a license filter: rights=a|b|c).
  const filter = typeof opts?.filter === 'string' && /^(&[a-zA-Z]+=[a-zA-Z0-9_|-]{1,60}){0,4}$/.test(opts.filter) ? opts.filter.replace(/\|/g, '%7C') : ''
  const limit = Math.min(Math.max(Number(opts?.limit) || 10, 1), 10)
  const page = Math.min(Math.max(Number(opts?.page) || 0, 0), 9)
  // The keys live on the server only: a picture search key an administrator connected in AI control
  // (sealed, read for each search, so a rotated key works at once), else the settings file's. No
  // browser ever receives them.
  // past Google's end nobody is asked, whatever keys are left on the server
  if (Date.now() >= GOOGLE_PICTURES_END) throw new Meteor.Error('not-configured', GOOGLE_ENDED)
  const keys = await googleKeys()
  if (!keys?.apiKey || !keys?.engineKey) throw new Meteor.Error('not-configured', NOT_SET_UP)
  const url = `https://customsearch.googleapis.com/customsearch/v1?cx=${
    encodeURIComponent(keys.engineKey)
  }&num=${limit}&safe=ACTIVE&searchType=image&key=${
    encodeURIComponent(keys.apiKey)
  }&start=${page * limit}&q=${encodeURIComponent(query)}${filter}`

  try {
    const imgSearchResult = await (
      await fetch(url, {
        // Ensure this referer is whitelisted in your Google Cloud Console
        headers: { Referer: 'https://slatebox.com' },
        // the key is in the URL: it never follows a redirect elsewhere
        redirect: 'error',
        signal,
      })
    ).json()

    if (imgSearchResult.error) {
      console.error(
        'Unable to search for images ',
        imgSearchResult.error.message
      )
      throw new Meteor.Error(
        'Unable to search for images: ',
        imgSearchResult.error.message
      )
    }
    return imgSearchResult
  } catch (err) {
    // a fetch error names the URL, and the URL carries the key: logged and returned without it
    const said = redactText(err.message, { keys: [keys.apiKey] })
    if (signal.reason !== ANSWERED) console.error('Unable to search for images', said)
    throw Object.assign(new Meteor.Error('Unable to search for images: ', said), { billed: false })
  }
}

method[CONSTANTS.methods.images.getColors] = async ({ imgUrl, imgType } = {}) => {
  check(imgUrl, String)
  check(imgType, String)
  const user = await Meteor.userAsync()
  if (user && imgType.startsWith('image')) {
    // Declare iType with let once, allowing reassignment.
    let iType = imgType.replace('image/', '')
    if (iType === 'jpg') {
      iType = 'jpeg' // Reassignment is now valid
    }

    // console.log('imgUrl', imgUrl)
    const base64 = await Meteor.callAsync(
      CONSTANTS.methods.utils.base64StringFromRemoteUrl,
      { type: iType, url: imgUrl }
    )
    // console.log('base64', base64)
    try {
      return await extractImagePalette(base64, 10, { who: user._id })
    } catch (error) {
      throw new Meteor.Error('colors-failed', error.message)
    }
  }
  return null
}

// A person removes a file they uploaded (the upload dialog's Remove File, a replaced or removed
// team logo): the exact key, read from the url the upload returned. It is released, not deleted at
// once: a slate, a presentation or a copy that still shows it keeps it (upload-removal.js).
method[CONSTANTS.methods.images.removeImage] = async function removeImage(opts) {
  check(opts, { url: String })
  if (!this.userId) return null
  const key = uploadKeyOf(opts.url, this.userId)
  if (!key) return false
  await releaseUploads([key])
  return true
}

// Server-only: a PNG of an SVG the server itself drew, stored in the bucket or returned as base64.
export async function svgToPng({
  svg,
  externalizeUrl = true,
  fileName,
  skipTimestamp = false,
  includeWidthHeight = false,
  resizeOptimization = true,
  compressionLevel = 6,
}) {
  {
    try {
      const start = Date.now()
      const fixedSvg = groundDrawn(svg)

      // Drawn in a child process with a time limit: the SVG may be a caller's (a presentation's
      // board, an AI visual), and drawing one has no cost bound of its own.
      const { png: pngBuffer, width, height } = await renderSvgToPng(fixedSvg, {
        resize: resizeOptimization ? { width: 600, height: 400, fit: 'inside' } : null,
        compressionLevel,
        timeoutMs: 20000,
        maxInputBytes: 25 * 1024 * 1024,
      })

      if (externalizeUrl) {
        const slateImageUrl = await storeImage(
          pngBuffer,
          fileName || new Date().valueOf(),
          false,
          'image/png',
          'png',
          skipTimestamp
        )
        console.log('image uploaded', {
          slateImageUrl,
          duration: Date.now() - start,
        })
        return includeWidthHeight
          ? { url: slateImageUrl, width, height }
          : slateImageUrl
      }
      return pngBuffer.toString('base64')
    } catch (e) {
      console.log('error in svgToPng', e)
      throw new Meteor.Error(
        `Unable to complete creating the visualization - please try again: ${e.message}`
      )
    }
  }
}

// Picture search for a note or a slate's background: the one picture search a browser can ask for. The server decides
// who may search, holds any key and asks the sources; the browser never does. Each search is counted by the meter like
// any agent request (searchPictures charges it to the running action: included amount (Pro credits), then balance; an
// own AI key never covers it).
method[CONSTANTS.methods.images.search] = async (opts) => {
  // open: more of pictures that came from the open collections, so from them again
  check(opts, Match.ObjectIncluding({ query: String, page: Match.Maybe(Match.Integer), shareId: Match.Maybe(Match.OneOf(String, null)), open: Match.Maybe(Boolean) }))
  const user = await Meteor.userAsync()
  // A guest is asked to register before the meter is asked anything.
  if (!user || user.isAnonymous) throw await guestRefusal()
  // a student's words never go to an outside search (classroom/outside-search.mjs), and nothing is counted
  await refusePictureSearch({ userId: user._id, shareId: opts.shareId })
  const how = { open: opts.open === true }
  return await moreFromHere(user, opts, how) ?? workOnOpened(user, opts.shareId, () => runAIAction({ feature: 'image-search', kind: 'imageSearch' }, () => searchForNote(user, opts, how)))
}

// Whether a picture search is there to offer: a registered person who may search from this slate, on a server whose operator
// has not turned it off (the open collections need no key). A browser shows a search box only when this says so. Nothing
// secret is returned.
method[CONSTANTS.methods.images.searchReady] = async (input = {}) => {
  check(input, { shareId: Match.Maybe(Match.OneOf(String, null)) })
  const user = await Meteor.userAsync()
  if (!user || user.isAnonymous) return false
  if (await pictureSearchRefusal({ userId: user._id, shareId: input.shareId })) return false
  return await pictureSourceNow() !== 'off'
}

// Someone picks a picture from the open collections, by its id: copied into this server's store as their upload.
// → { url, width, height, credit }
method[CONSTANTS.methods.images.use] = async (opts) => {
  check(opts, { id: String, shareId: Match.Maybe(Match.OneOf(String, null)) })
  const user = await Meteor.userAsync()
  if (!user || user.isAnonymous) throw await guestRefusal()
  return usePicture({ user, id: opts.id, shareId: opts.shareId }).then(({ url, width, height, credit }) => ({ url, width, height, credit }))
}

// an agent outside may name any slate: one that is not there is no slate of theirs (outside-search.mjs unasked). Where agents have
// no pictures at all, that is what they hear.
const refuseFor = (careful) => (careful && carefulPicturesNow() ? (who) => refuseAgentPictures({ ...who, outside: true }) : refusePictureSearch)

// The same two steps for the registry actions (actions/pictures.mjs), for the account that calls.
// careful: an agent is asking (nobody has looked at the picture). A student is refused first, and has none.
// shareId: the slate the picture goes on (null: none), for who may search outside from it (classroom/outside-search.mjs).
export async function usePicture({ user, id, shareId, dryRun = false, careful = false }) {
  await refuseFor(careful)({ userId: user._id, shareId })
  if (!switches().museums) throw new Meteor.Error('not-configured', switches().off ? SEARCH_OFF : NOT_SET_UP)
  if (careful && !carefulPicturesNow()) throw new Meteor.Error('not-configured', NOT_FOR_THEM)
  return inWords(() => keepPicture({ userId: user._id, id, dryRun, careful }))
}

/** A found picture for a presentation, by its id, stored under a presentation's own name: its address, or null. */
export async function pictureForDeck({ userId, id, withinMs }) {
  const now = new Date()
  const name = (ext) => `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/presentation_${userId}_${Random.id()}.${ext}`
  return keepPicture({ userId, id, careful: true, withinMs, name }).then(({ stored }) => stored, () => null)
}

/** "Another picture" where the free ones answer: refused with words once this person has copied a day's worth. */
export async function refusePastCopies(userId) {
  if (!(await copiesLeft(userId))) throw new Meteor.Error('picture-limit', 'That is all the found pictures for today. Try drawn art, or come back tomorrow.')
}

export async function searchPicturesFor(user, opts, { careful = false } = {}) {
  await refuseFor(careful)({ userId: user._id, shareId: opts.shareId ?? null })
  const how = { open: true, careful }
  return await moreFromHere(user, opts, how) ?? workOnOpened(user, opts.shareId, () => runAIAction({ feature: 'image-search', kind: 'imageSearch', userId: user._id }, () => searchForNote(user, opts, how)))
}

// Whether a drawing may ask for searched pictures: there for an agent here (Google's while it lasts, the open collections only
// where they are turned on for agents: pictureForNote), open to this person and slate, and paid for by their request. The
// agent is only told about pictures it can have (processConversation.js).
export async function picturesOpen({ userId, shareId }) {
  if (await pictureSourceNow() === 'off') return false
  const keys = carefulPicturesNow() ? null : await googleKeys()
  if (!carefulPicturesNow() && !(keys?.apiKey && keys?.engineKey && Date.now() < GOOGLE_PICTURES_END)) return false
  if (await agentPicturesRefusal({ userId, shareId })) return false
  // never a guest's, also on a server that counts nothing
  if ((await mayAsk(userId)).guest) return false
  return fixedUseOpen({ kind: 'imageSearch', costMicros: FIXED_PRICES.imageSearch })
}

// "More pictures" where every collection's answer is here already: nobody is asked and nothing is counted, so nobody needs an allowance for
// it. null where a request would go out (then it is a search like any), and where it cannot be told.
async function moreFromHere(user, opts, { open = false, careful = false }) {
  if (!(opts.page > 0) || !switches().museums || (careful && !carefulPicturesNow())) return null
  const source = await pictureSourceNow()
  if (source === 'off' || (source === 'google' && !open)) return null
  let here = true
  const search = async (asked) => {
    const found = await openPictures.search({ ...asked, thumbnails: true, who: user._id, careful, here: true })
    here = Boolean(found)
    return found && asItems(found)
  }
  const found = await searchImagesForNote({ search }, user, opts).catch(() => null)
  return here ? found : null
}

async function searchForNote(user, opts, { open = false, careful = false } = {}) {
  try {
    return await searchImagesForNote({
      search: ({ query, page, limit }) => searchPictures({ query, page, limit, thumbnails: true, who: user._id, open, careful }),
    }, user, opts)
  } catch (err) {
    if (err instanceof PictureSearchRefused) throw new Meteor.Error(err.code, err.message)
    // The meter's own refusals (no Pro, included amount used up, no balance) keep their wording.
    if (err instanceof Meteor.Error && err.error !== 'Unable to search for images: ') throw err
    throw new Meteor.Error('search-failed', 'Pictures could not be searched just now. Try again in a moment.')
  }
}

Meteor.methods(method)
