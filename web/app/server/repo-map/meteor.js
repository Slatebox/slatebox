// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Maps of public GitHub repositories (/map), the Meteor side: the kept maps' collection, the reader's process, the
// counters, the pages' routes (mounted by ../apiHooks.js, ahead of the app's page), "Edit a copy" (repoMap.copy) and an
// administrator's removals (repoMap.admin.*). Its indexes are declared in server/indexes/repo-maps.mjs.
// Off until settings.repoMap.on or SLATEBOX_REPO_MAP (imports/api/common/repo-map/setting.mjs); docs/repo-maps.md.
/* global Assets */
import { applyPlanToJSON } from 'slateboxjs/operations'
import { Meteor } from 'meteor/meteor'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { cleanLabel } from '../../imports/api/common/growth.mjs'
import { blockedRepos, quotasOf, repoMapOn } from '../../imports/api/common/repo-map/setting.mjs'
import { repoOf } from '../../imports/api/common/repo-map/address.mjs'
import { slateContent } from '../../imports/api/common/repo-map/slate.mjs'
import { createWindowQuota } from '../actions/rate-limit.mjs'
import { createBudget } from '../attestations/routes.mjs'
import { renderSvgToPng } from '../common/render-svg.mjs'
import { growth } from '../growth/meteor.js'
import { addressHash } from '../metering/address-store-meteor'
import { requestAddress, visitorBucket } from '../metering/client-address.mjs'
import { isInstanceAdmin } from '../permissions'
import { loadFaces } from '../learn/course-og.mjs'
import { createWorkshopSlate } from '../methods/creative-slates'
import { createRepoMaps } from './core.mjs'
import { headOf } from './git-source.mjs'
import { CONTACT, problemWords } from './page.mjs'
import { pictureSvg } from './picture.mjs'
import { createMapRoutes, keepPictures } from './routes.mjs'
import { SCAN, scanApart } from './scan.mjs'
import { rssOf } from '../apart/child.mjs'
import { freeMb } from '../apart/readings.mjs'
import { readersRoom } from '../apart/room.mjs'
import { SourceError } from './git-source.mjs'
import { preparedOf } from './well-known.mjs'

const RepoMaps = new Mongo.Collection('repoMaps')
const rows = RepoMaps.rawCollection()
const cloud = isCloudEdition(Meteor.settings)
const on = () => repoMapOn(process.env, Meteor.settings)
const origin = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, '')
// where an owner asks for a removal: the operator's own address, or Slatebox's on Slatebox Cloud
const contact = () => {
  const own = Meteor.settings.repoMap?.contactUrl
  return typeof own === 'string' && /^(?:https:\/\/|mailto:)[^\s"<>]+$/.test(own) ? own : cloud ? CONTACT : null
}
const blocked = () => blockedRepos(process.env, Meteor.settings)
const log = (...words) => console.error(...words) // eslint-disable-line no-console

let source = null
const reader = () => (source ||= Assets.getTextAsync('repo-map/worker.cjs').catch((error) => { source = null; throw error }))

// A reading's memory is beside the app's: where the container says how much memory it has and uses, one is not
// started without that much to spare (another server takes it, or this one a little later). Said in the log, at most
// every ten minutes: a cluster whose servers never have the room makes no new maps.
let saidFull = 0
function room() {
  const spare = freeMb() - readersRoom.owed()
  if (spare > SCAN.needMb) return true
  if (Date.now() - saidFull > 600000) {
    saidFull = Date.now()
    log(`[repo-map] no memory for a reading: ${Math.round(spare)} MB to spare, ${SCAN.needMb} needed`)
  }
  return false
}

// the visitor's own network (metering/client-address.mjs), or null when only a proxy's address is known: counting by that
// would give everyone one count
const addressOf = (req) => visitorBucket(requestAddress(req))

// (some time has passed since room(): it is looked at once more, and counted, as the reading starts)
async function scan(at) {
  const source = await reader()
  const mine = await readersRoom.take({ needMb: SCAN.needMb, mostMb: SCAN.rssMb, waitMs: 0, spare: freeMb }).catch((error) => { throw new SourceError('no_room', error.message) })
  try {
    return await scanApart(source, at, { spare: freeMb, memoryOf: mine.watching(rssOf) })
  } finally {
    mine.end()
  }
}

const maps = createRepoMaps({
  rows,
  head: (at) => headOf(at),
  scan,
  room,
  quota: createWindowQuota({ collection: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('apiRateWindows') }),
  // an address is counted by a hash of it made with this server's key (metering/address-store.mjs), for at most two days
  // (null: one that stands for many people, a proxy's, which only the limits for everyone hold)
  addressKey: (address) => addressHash('repo-map', address),
  blocked,
  quotas: () => quotasOf(Meteor.settings),
  onMade: () => { growth.anonymousStep({ step: 'map-made' }).catch(() => {}) },
  log,
})

let faces = null
const picture = keepPictures(async (value) => {
  faces ||= loadFaces()
  return (await renderSvgToPng(pictureSvg(value, faces), { density: 72, timeoutMs: 15000, maxInputBytes: 4 * 1024 * 1024, limitInputPixels: 4e6, waitMs: 8000 })).png
})

// where a view came from: the link's own label (?ref=), else the site it was on, never its page
function cameFrom(req) {
  const ref = cleanLabel(new URL(req.originalUrl || '/', 'http://map.invalid').searchParams.get('ref') ?? '')
  if (ref) return ref
  try {
    const host = new URL(String(req.headers.referer || '')).host
    return host && host !== new URL(origin()).host ? cleanLabel(host) : null
  } catch {
    return null
  }
}

/** The routes of /map on the app's express app. */
export function mountRepoMaps(app) {
  app.use(createMapRoutes({
    maps, on, origin, contact, picture, log,
    blocked: (at) => maps.isOut(at),
    allowed: createBudget(),
    addressOf,
    count: (step, kind, req) => { growth.anonymousStep({ step, kind, source: cameFrom(req), headers: req.headers }).catch(() => {}) },
  }))
}

const name = (value) => typeof value === 'string' && value.length <= 100
Meteor.methods({
  // A map as a slate of the caller's own (a guest's too): private, as any new slate is, stored once per request id.
  async [CONSTANTS.methods.repoMap.copy](input) {
    check(input, { owner: Match.Where(name), repo: Match.Where(name), requestId: Match.Where((value) => typeof value === 'string' && /^[a-zA-Z0-9]{17}$/.test(value)) })
    if (!on()) throw new Meteor.Error('turned-off', 'Maps of GitHub repositories are turned off on this server.')
    const at = repoOf(input.owner, input.repo)
    if (!at) throw new Meteor.Error('not-found', 'That is not a GitHub repository address.')
    const user = await Meteor.userAsync()
    if (!user) throw new Meteor.Error('sign-in', 'Open Slatebox again to make a copy.')
    const answer = await maps.get(at, { address: visitorBucket(this.connection?.clientAddress), waitMs: 30000 })
    if (answer.state !== 'ready' || !answer.value.layouts) {
      const words = answer.state === 'problem' ? problemWords(answer.code, answer.retryAfter) : 'There is nothing to copy yet. Open the map and try again.'
      throw new Meteor.Error('no-map', words)
    }
    const content = slateContent(answer.value.map, { apply: applyPlanToJSON, origin: origin(), layout: answer.value.layouts.wide })
    const shareId = await createWorkshopSlate(user, content, `map-${user._id}-${input.requestId}`, 'repo-map')
    growth.anonymousStep({ step: 'map-copy', headers: this.connection?.httpHeaders || {} }).catch(() => {})
    return shareId
  },

  // An owner asked for no map (or asks for it again): for a server administrator, from the next request on every server.
  async [CONSTANTS.methods.repoMap.adminList]() {
    await onlyAdmin()
    const out = await rows.find({ _id: { $gte: 'block:', $lt: 'block;' } }, { limit: 500, sort: { _id: 1 } }).toArray()
    return { on: on(), setting: [...blocked()].sort(), taken: out.map((row) => ({ entry: row.taken, at: row.at })) }
  },
  async [CONSTANTS.methods.repoMap.adminBlock](input) {
    check(input, { entry: Match.Where((value) => typeof value === 'string' && value.length <= 300), out: Boolean })
    const user = await onlyAdmin()
    const entry = await maps.block(input.entry, { out: input.out, by: user })
    if (!entry) throw new Meteor.Error('not-found', 'Write owner/repository, or an owner.')
    return entry
  },
})
async function onlyAdmin() {
  const userId = Meteor.userId()
  if (!(await isInstanceAdmin(userId))) throw new Meteor.Error('denied', 'Only an administrator of this server can do this.')
  return userId
}
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.repoMap.copy, connectionId: () => true }, 5, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.repoMap.copy, clientAddress: () => true }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.repoMap.copy, userId: (userId) => Boolean(userId) }, 10, 60000)

Meteor.startup(async () => {
  await maps.dropBlocked()
  // well-known repositories, one at a time and only in a quiet moment; each server asks now and then, the pace is shared
  const list = preparedOf(Meteor.settings, { cloud })
  if (on() && list.length) {
    const next = () => Meteor.setTimeout(() => { maps.prepare(list).catch((error) => log('[repo-map] prepare', error?.message)).finally(next) }, (10 + Math.random() * 20) * 60000)
    next()
  }
})
