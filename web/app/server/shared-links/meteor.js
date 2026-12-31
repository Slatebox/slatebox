// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Shared links (/s/<id>), the Meteor side: the two collections, the file store, the routes (mounted by ../apiHooks.js, ahead
// of the app's page), what links.* need (../actions/links.mjs), the player's method, the maker's own pictures, and what
// goes when a slate or an account does. Its indexes are declared in server/indexes/shared-links.mjs.
import { Meteor } from 'meteor/meteor'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { Random } from 'meteor/random'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { SlateAccess, SlatePresentations, Slates } from '../../imports/api/common/models'
import { SvgSanitizeError } from '../../imports/api/common/export-svg-sanitize.mjs'
import { sharedLinksOn } from '../../imports/api/common/shared-links/flag.mjs'
import { playedDeckOf } from '../actions/presentations.mjs'
import { problem } from '../actions/errors.mjs'
import { principalFromUser } from '../actions/principal.mjs'
import { createWindowQuota } from '../actions/rate-limit.mjs'
import { createRequestLimit } from '../address-limit.mjs'
import { drawnSvg } from '../common/clean-svg.mjs'
import { deleteStoredFile, readStoredObject, storeSharedFile } from '../common/fileStore'
import { photoKind } from '../common/photo-clean.mjs'
import { PictureError, drawPicture } from '../common/picture-worker.mjs'
import { plainSetInTurns } from '../common/plain-stored.mjs'
import { deckAuthorMayKeep } from '../common/slate-access'
import { sharedPictures } from '../common/shared-picture-meteor.js'
import { isGuarded } from '../link-protection/guard.mjs'
import { generalGrantSelector, sharingVisibility } from '../methods/general-slate-link.mjs'
import { asStored, playerChrome, publishedDeckOf, publishedToTakeDown, takeDownPublished } from '../methods/presentations'
import { withOwnSteps } from '../../imports/ui/components/presentations/presentationBake.mjs'
import { slateInArchive, slateProjectRoleOf } from '../projects/access-meteor'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { endHeldLinksWith } from '../roster/held-slates-meteor.js'
import { singleton } from '../singleton'
import { growth } from '../growth/meteor.js'
import { createSharedLinks } from './core.mjs'
import { createLinkCounts } from './counting.mjs'
import { createDrawLate, createDrawNow } from './draw.mjs'
import { MAX_KEPT_FILE, createLinkFiles } from './files.mjs'
import { pageOf, presentCardHead } from './page.mjs'
import { createSharedRoutes } from './routes.mjs'

const SharedLinks = new Mongo.Collection('sharedLinks')
const SharedLinkVersions = new Mongo.Collection('sharedLinkVersions')
const versions = SharedLinkVersions.rawCollection()
const origin = () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()
const log = (...words) => console.error(...words) // eslint-disable-line no-console
const on = () => sharedLinksOn(Meteor.settings)
// before any page is sent: the app offers no link where none can be made
if (!on()) (Meteor.settings.public ||= {}).sharedLinksOff = true // (on the very object browsers are sent)
const cloud = isCloudEdition(Meteor.settings)
// where a page can be reported: the operator's own address, or Slatebox's on Slatebox Cloud
const own = Meteor.settings.sharedLinks?.reportUrl
const report = typeof own === 'string' && /^(?:https:\/\/|mailto:)[^\s"<>]+$/.test(own) ? own : cloud ? 'https://slatebox.com/contact/' : null

// (one in a worn style plays the steps somebody changed by hand: presentationBake.mjs withOwnSteps)
// (stepWords: what its steps say is what whoever opens the link reads over the stage, as in actions/mount.js)
const latestPresentation = async (shareId, userId, { withSteps = false } = {}) => {
  const row = withOwnSteps(await asStored(await SlatePresentations.findOneAsync(
    { slateShareId: shareId, userId, viewpoints: { $type: 'array' }, ...(withSteps && { 'viewpoints.0': { $exists: true } }) },
    { sort: { version: -1 } }
  )))
  return row && { ...row, stepWords: true }
}
// the deck a reader plays: their own latest, else the slate's published one (presentations.get and exports.presentation)
const deckDeps = { latestPresentation, publishedPresentation: async (shareId, options) => {
  const slate = await Slates.findOneAsync({ shareId }, { fields: { _id: 1, userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1 } })
  return slate ? publishedDeckOf(slate, options) : null
}, deckAuthorMayKeep }
async function deckOf(shareId, principal, slate) {
  try {
    return await playedDeckOf(deckDeps, shareId, principal, slate, { withSteps: true })
  } catch (error) {
    if (error?.status === 404) return null
    throw error
  }
}

/** The slate's invitation link: its address, and whether a password or an end date stands before it. */
async function inviteOf(slate) {
  if (sharingVisibility(slate) !== 'unlisted') return null
  const grant = await SlateAccess.findOneAsync({ ...generalGrantSelector(slate._id), type: 'unlisted' })
  return grant?.accessKey ? { url: new URL(`/canvas/${grant.accessKey}`, origin()).href, protected: isGuarded(grant) } : null
}

const drawLate = createDrawLate()
const files = createLinkFiles({
  versions,
  store: { put: ({ key, bytes, contentType }) => storeSharedFile({ body: bytes, key, contentType }), read: readStoredObject, remove: deleteStoredFile },
  newName: () => Random.id(32),
  draw: drawLate,
  log,
})
const quota = createWindowQuota({ collection: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('apiRateWindows') })

const counts = createLinkCounts({ growth, opened: (linkId) => sharedLinks.opened(linkId) })

export const sharedLinks = createSharedLinks({
  links: SharedLinks.rawCollection(),
  versions,
  slates: Slates.rawCollection(),
  users: Meteor.users.rawCollection(),
  files,
  draw: createDrawNow({ quota }),
  projectRoleOf: (board, user, { token = false } = {}) => slateProjectRoleOf(board, user, { token }),
  inArchive: slateInArchive,
  // (the roster loads after this: it ends these links itself)
  goesWithClass: async (board) => (await import('../roster/meteor')).rosters.goesWithEndedClass(board._id),
  deckOf,
  // the same reading every save gives a slate: only plain styles and drawings go into what a link shows
  plain: (slate) => plainSetInTurns(slate),
  inviteOf,
  copies: () => cloud,
  on,
  newId: () => Random.id(22),
  count: counts,
  log,
})

const notPublished = () => problem(404, 'not_found', 'That presentation is not published, or not yours to take down.')
/** What links.* need beside what the actions have (server/actions/mount.js). */
export const sharedLinkDeps = {
  sharedLinks,
  // a file made of a slate, by the person or their agent (exports.*, audit.recordDownload)
  countExport: counts.exported,
  inviteOf,
  publishedBy: (userId, { limit }) => SlatePresentations.find(
    { userId, isPublished: true },
    { fields: { slateShareId: 1, name: 1, updated: 1 }, sort: { updated: -1 }, limit }
  ).fetchAsync(),
  // a published presentation of theirs to take down: { name, shareId }, and what turning it off does
  async publishedDeck(principal, id) {
    const deck = await publishedToTakeDown(principal.userId, id).catch((error) => { throw error?.error === 'slate-denied' ? notPublished() : error })
    if (!deck?.shareId) throw notPublished()
    return deck
  },
  async unpublishDeck(principal, id) {
    const { shareId } = await sharedLinkDeps.publishedDeck(principal, id)
    await takeDownPublished(principal.userId, id)
    return { shareId }
  },
}

/** The routes of /s on the app's express app. */
export function mountSharedLinks(app) {
  // a page with its pictures is a few requests; one address can be a whole school (address-limit.mjs)
  const over = createRequestLimit({ name: 'shared links', perAddress: 1200, everyone: 20000, busy: 15000 })
  app.use(createSharedRoutes({ links: sharedLinks, files, origin, over, count: counts.visited, start: cloud, report, pictures: sharedPictures, log }))
}

/** What the player plays for a shared link, in the shape of presentations.forPlayer, or null: asked on every play. */
export async function forPlayer(linkId) {
  const opened = await sharedLinks.playing(linkId)
  return opened && { presentation: opened.presentation, ...(await playerChrome(opened.slate)), copy: sharedLinks.copyOf(opened), agentMade: opened.link.agentMade === true }
}

/** What the page of a shared presentation says of itself in its first HTML (startup.js): { title, head }, or null. */
export async function presentHead(pathname) {
  const [, linkId] = /^\/s\/([A-Za-z0-9]{22})\/present\/?$/.exec(pathname) || []
  const opened = linkId ? await sharedLinks.open(linkId) : null
  if (opened?.state !== 'on' || !opened.link.forms.includes('present')) return null
  const version = await sharedLinks.pageVersionOf(opened.link)
  return version ? { title: version.name, head: presentCardHead(pageOf({ link: opened.link, version, origin: origin() })) } : null
}

const PNG = /^data:image\/png;base64,/
// the most pixels a slate's own drawing may have, read a few rows at a time (as for a preview: methods/cloudLinks.js)
const PNG_PIXELS = 68_000_000
/** A PNG a browser drew, read as a picture and written again, in its turn (picture-worker.mjs): → { form, bytes, width, height }. */
async function pngOf(data, form, who) {
  const bytes = Buffer.from(data.replace(PNG, '').trim(), 'base64')
  if (photoKind(bytes) !== 'png') throw new Meteor.Error('invalid-image', 'That picture is not a PNG image.')
  const made = await drawPicture(bytes, { who, as: 'png', maxPngInOrder: PNG_PIXELS, ...(form === 'card' && { maxSide: 1200 }) })
    .catch((error) => { throw new Meteor.Error('invalid-image', error instanceof PictureError ? error.message : 'That picture could not be read.') })
  return { form, bytes: made.data, width: made.width, height: made.height }
}
const picture = Match.Where((value) => typeof value === 'string' && value.length > 0 && value.length <= MAX_KEPT_FILE)

Meteor.methods({
  async [CONSTANTS.methods.sharedLinks.forPlayer](linkId) {
    check(linkId, String)
    return forPlayer(linkId)
  },
  // The pictures the maker's browser drew, over the server's: they show the photos the server leaves out. Only for the
  // person who just shared it, over that version (core putPictures).
  async [CONSTANTS.methods.sharedLinks.setPictures](input) {
    check(input, { linkId: String, version: Match.Integer, drawnFrom: String, png: Match.Optional(picture), svg: Match.Optional(picture) })
    const user = await Meteor.userAsync()
    if (!user) throw new Meteor.Error('sign-in', 'Sign in to share this slate.')
    const principal = principalFromUser(user, [])
    const drawnFrom = { drawnFrom: input.drawnFrom }
    try {
      // whose link it is and which version, before a byte of what was sent is read
      await sharedLinks.mayPutPictures(principal, input.linkId, input.version, drawnFrom)
      // (what this page sends next, a save for one, does not wait for it)
      this.unblock()
      const pictures = []
      if (input.png) pictures.push(await pngOf(input.png, 'png', user._id), await pngOf(input.png, 'card', user._id))
      const svg = input.svg && (await drawnSvg(input.svg, { who: user._id, connection: this.connection }))
      if (svg) pictures.push({ form: 'svg', bytes: svg })
      await sharedLinks.putPictures(principal, input.linkId, input.version, pictures, drawnFrom)
    } catch (error) {
      if (error instanceof SvgSanitizeError) throw new Meteor.Error('invalid-image', 'That SVG could not be read.')
      throw error?.status ? new Meteor.Error(error.code, error.message) : error
    }
    return true
  },
})
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.sharedLinks.forPlayer, connectionId: () => true }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.sharedLinks.forPlayer, clientAddress: () => true }, 1200, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.sharedLinks.setPictures, userId: (userId) => Boolean(userId) }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.sharedLinks.setPictures, connectionId: () => true }, 10, 60000)

// a slate deleted for good, an account removed (removal-hooks.mjs)
addRemovalHooks({ slatesRemoved: sharedLinks.slatesRemoved, accountRemoved: sharedLinks.accountRemoved })
// a class slate an account only held, when that account goes (roster/held-slates.mjs release)
endHeldLinksWith(sharedLinks.endHeld)

Meteor.startup(() => {
  singleton('sharedLinks.sweep', 24 * 60 * 60 * 1000, () => sharedLinks.sweep(), { firstAfterMs: 20 * 60 * 1000 })
})
