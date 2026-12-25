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
import { chargeFixed, fixedUseOpen, runAIAction } from '../metering/context.mjs'
import { FIXED_PRICES } from '../metering/prices.mjs'
import { auxCredential } from './ai/ai-settings'
import { redactText } from '../exec/redact.mjs'
import { agentPicturesRefusal, pictureSearchRefusal, refuseAgentPictures, refusePictureSearch } from '../classroom/outside-search-meteor.js'
import { museumPicturesHere } from '../../imports/api/common/design/parts.mjs'
import { GOOGLE_PICTURES_END, carefulPictures, pictureSource } from '../pictures/choice.mjs'
import { unsafeSearch } from '../pictures/safety.mjs'
import { keepPicture, openPictures } from '../pictures/meteor.js'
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
const NOT_FOR_THEM = 'Finding free pictures is not turned on for agents on this server.'

// Agents and presentations have the open collections only where the operator turned them on (pictures/choice.mjs).
const carefulPicturesNow = () => museumPicturesHere() && carefulPictures(Meteor.settings)

/** Whether a presentation's pictures come from the open collections (else from Google, as they did before them). */
export const openPicturesForDecks = () => carefulPicturesNow()

/**
 * Every picture search on this server: the panel's, the chat's, an agent's, and the pictures a presentation or a drawing
 * asks for. Google while it lasts (its failure is answered from the open collections), then the open collections
 * (server/pictures). Where those are off (design/parts.mjs pictures, as they are by default), it is Google's alone, as before
 * them. Answers in the one shape the callers read: { items: [{ link, title, displayLink, image: { width,
 * height, thumbnailLink, contextLink }, picture? }], queries: { nextPage }, notice? }. picture is the credit of a picture
 * from the open collections, its id what keepPicture takes. Counted like every picture search, once for each request.
 * strict: only pictures whose own words say the whole search; thumbnails: small pictures for a person to choose from;
 * open: only the open collections, also while Google still answers. careful: nobody looks at the picture
 * first. Off, as it is by default (pictures/choice.mjs carefulPictures), such a search is Google's alone, as it was in 2.70.1, and
 * ends with it; and where only the open collections would do (open), there is none. On, it is only pictures their collection's own
 * labels vouch for (pictures/safety.mjs), from the open collections on both sides of Google's end. filter: Google's own extra
 * parameters. withinMs: the most the search may take.
 * Every refusal is a Meteor.Error with words for the person.
 */
export async function searchPictures(opts) {
  const query = String(opts?.query ?? '').trim().slice(0, 200)
  if (!query) return null
  const careful = opts?.careful === true
  let source = await pictureSourceNow()
  if (careful && !carefulPicturesNow() && source !== 'off') {
    if (opts?.open === true) throw new Meteor.Error('not-configured', NOT_FOR_THEM)
    // past its end nobody is asked, and nobody is charged for an answer that cannot come
    if (Date.now() >= GOOGLE_PICTURES_END) throw new Meteor.Error('not-configured', NOT_SET_UP)
    return searchGoogleImages(opts)
  }
  if (!museumPicturesHere() && source !== 'off') {
    if (opts?.open === true) throw new Meteor.Error('not-configured', NOT_SET_UP)
    return searchGoogleImages(opts)
  }
  if (unsafeSearch(query)) throw new Meteor.Error('invalid', NOT_OFFERED)
  // the chat and the API take only pictures with an id and a license (pictures.search)
  if ((opts?.open === true || careful) && source === 'google') source = 'open'
  if (source === 'off') throw new Meteor.Error('not-configured', SEARCH_OFF)
  if (source === 'google') {
    try {
      return await searchGoogleImages(opts)
    } catch (error) {
      // the meter's refusals are the answer; only Google's own failure is made good here (and was counted already)
      if (error?.error !== 'Unable to search for images: ') throw error
    }
  }
  const limit = Math.min(Math.max(Number(opts?.limit) || 9, 1), 10)
  const page = Math.min(Math.max(Number(opts?.page) || 0, 0), 9)
  const { records, more } = await inWords(() => openPictures.search({
    query, page, limit, careful, strict: opts?.strict === true, thumbnails: opts?.thumbnails === true, who: opts?.who, ...(opts?.withinMs && { withinMs: opts.withinMs }),
  }))
  // counted once there is a picture to show: a search that could not be made, or that found nothing, is not charged
  if (source !== 'google' && records.length) await chargeFixed({ ref: `search_${Random.id()}`, kind: 'imageSearch', costMicros: FIXED_PRICES.imageSearch, model: 'open-pictures' })
  return {
    items: records.map((record) => ({
      link: record.image,
      title: record.title,
      displayLink: record.source,
      image: { width: record.width, height: record.height, thumbnailLink: record.small, contextLink: record.page },
      picture: creditOf(record),
    })),
    queries: { nextPage: more ? [{}] : [] },
    ...(openPictures.notice() && { notice: openPictures.notice() }),
  }
}

// The open search's refusals as a method's: a plain error would reach the person as "Internal server error".
async function inWords(work) {
  try {
    return await work()
  } catch (err) {
    if (err instanceof PictureRefused) throw new Meteor.Error(err.code, err.message)
    if (err instanceof PicturesUnavailable) throw new Meteor.Error('search-failed', err.message)
    throw err
  }
}

/**
 * One picture for a note the agent makes, where nobody chooses. With the open collections on for agents: only one whose own words
 * say all that was asked for and whose collection's labels vouch for it (careful), copied into the file store, with its credit.
 * Off (the default): Google's first result, linked, as in 2.70.1. null when there is none (the note is made without a picture).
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
  const query = String(opts?.query ?? '').slice(0, 200)
  // Extra Google parameters from server code only (a license filter: rights=a|b|c).
  const filter = typeof opts?.filter === 'string' && /^(&[a-zA-Z]+=[a-zA-Z0-9_|-]{1,60}){0,4}$/.test(opts.filter) ? opts.filter.replace(/\|/g, '%7C') : ''
  const limit = Math.min(Math.max(Number(opts?.limit) || 10, 1), 10)
  const page = Math.min(Math.max(Number(opts?.page) || 0, 0), 9)
  // The keys live on the server only: a picture search key an administrator connected in AI control
  // (sealed, read for each search, so a rotated key works at once), else the settings file's. No
  // browser ever receives them.
  const keys = query ? await googleKeys() : null
  if (query && (!keys?.apiKey || !keys?.engineKey)) throw new Meteor.Error('not-configured', NOT_SET_UP)
  if (query) await chargeFixed({ ref: `search_${Random.id()}`, kind: 'imageSearch', costMicros: FIXED_PRICES.imageSearch, model: 'google-cse' })
  if (query) {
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
      console.error('Unable to search for images', said)
      throw new Meteor.Error('Unable to search for images: ', said)
    }
  }
  return null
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
  check(opts, Match.ObjectIncluding({ query: String, page: Match.Maybe(Match.Integer), shareId: Match.Maybe(Match.OneOf(String, null)) }))
  const user = await Meteor.userAsync()
  // A guest is asked to register before the meter is asked anything.
  if (!user || user.isAnonymous) throw new Meteor.Error('register', 'Register (it takes a second) to search for pictures.')
  // a student's words never go to an outside search (classroom/outside-search.mjs), and nothing is counted
  await refusePictureSearch({ userId: user._id, shareId: opts.shareId })
  return runAIAction({ feature: 'image-search', kind: 'imageSearch' }, () => searchForNote(user, opts))
}

// Whether a picture search is there to offer: a registered person, on a server whose operator has not turned it off (the
// open collections need no key; where they are off, Google's has to be there), from a slate
// that may search outside (classroom/outside-search.mjs). A browser shows a search box only when this says so. Nothing
// secret is returned.
method[CONSTANTS.methods.images.searchReady] = async (input = {}) => {
  check(input, { shareId: Match.Maybe(Match.OneOf(String, null)) })
  const user = await Meteor.userAsync()
  if (!user || user.isAnonymous) return false
  if (await pictureSearchRefusal({ userId: user._id, shareId: input.shareId })) return false
  if (!museumPicturesHere()) {
    const keys = await googleKeys()
    if (!keys?.apiKey || !keys?.engineKey || Date.now() >= GOOGLE_PICTURES_END) return false
  }
  return await pictureSourceNow() !== 'off'
}

// Someone picks a picture from the open collections, by its id: copied into this server's store as their upload.
// → { url, width, height, credit }
method[CONSTANTS.methods.images.use] = async (opts) => {
  check(opts, { id: String, shareId: Match.Maybe(Match.OneOf(String, null)) })
  const user = await Meteor.userAsync()
  if (!user || user.isAnonymous) throw new Meteor.Error('register', 'Register (it takes a second) to search for pictures.')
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
  if (!museumPicturesHere()) throw new Meteor.Error('not-configured', NOT_SET_UP)
  if (await pictureSourceNow() === 'off') throw new Meteor.Error('not-configured', SEARCH_OFF)
  if (careful && !carefulPicturesNow()) throw new Meteor.Error('not-configured', NOT_FOR_THEM)
  return inWords(() => keepPicture({ userId: user._id, id, dryRun, careful }))
}

/** A found picture for a presentation, by its id, stored under a presentation's own name: its address, or null. */
export async function pictureForDeck({ userId, id, withinMs }) {
  const now = new Date()
  const name = (ext) => `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/presentation_${userId}_${Random.id()}.${ext}`
  return keepPicture({ userId, id, careful: true, limited: false, withinMs, name }).then(({ stored }) => stored, () => null)
}

export async function searchPicturesFor(user, opts, { careful = false } = {}) {
  await refuseFor(careful)({ userId: user._id, shareId: opts.shareId ?? null })
  return runAIAction({ feature: 'image-search', kind: 'imageSearch', userId: user._id }, () => searchForNote(user, opts, { open: true, careful }))
}

// Whether there is any search pictureForNote could make: the open collections where agents may use them, else Google's.
async function picturesForAgents() {
  if (await pictureSourceNow() === 'off') return false
  if (carefulPicturesNow()) return true
  const keys = await googleKeys()
  return Boolean(keys?.apiKey && keys?.engineKey) && Date.now() < GOOGLE_PICTURES_END
}

// Whether a drawing may ask for searched pictures: set up here, open to this person and slate, and paid for by their
// request. The agent is only told about pictures it can have (processConversation.js).
export async function picturesOpen({ userId, shareId }) {
  if (!await picturesForAgents() || await agentPicturesRefusal({ userId, shareId })) return false
  return fixedUseOpen({ kind: 'imageSearch', costMicros: FIXED_PRICES.imageSearch })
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
