// The Meteor side of the start page's use-case interview and its tiles: the real dependencies in,
// the services out (deps.startTiles in server/actions/mount.js, created after the library because a
// build saves library drafts and opens them on a slate through the same doors), the method the
// interview's turns call ('start.interview.turn'), the per-person rate limits, and the index.
// Everything it wires runs without Meteor in the tests (interview-core.mjs, tiles-core.mjs,
// ../personal/open-slate.mjs).
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { createHash } from 'node:crypto'
import { Random } from 'meteor/random'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { PersonalTiles, Slates } from '../../imports/api/common/models'
import CONSTANTS from '../../imports/api/common/constants'
import req from '../methods/ai/req'
import { withHeldFiles } from '../methods/ai/held-file.mjs'
import { messageFiles } from '../chat-files/meteor'
import { SlateTrash } from '../trash/meteor'
import { furtherBoards, isBoard } from '../../imports/api/common/first-board.mjs'
import { resolveRequestConnection, surfaceOffFor } from '../methods/ai/ai-settings'
import { draftForTile } from '../methods/workshops'
import { markNothingMade, partMade, runAIAction } from '../metering/context.mjs'
import { stoppable } from '../metering/left-asks-meteor.js'
import { aiRefusal, meterIo } from '../metering/meteor'
import { giveBackUnkept } from '../metering/allowance.mjs'
import { aiRefusalDetails } from '../metering/refusal-pay.mjs'
import { COPY, dayKey } from '../metering/policy.mjs'
import { ESTIMATES } from '../metering/prices.mjs'
import { oneAtATime } from '../common/turns.mjs'
import { untilStopped, wasStopped } from '../common/stopped-ask.mjs'
import { profileStore } from '../profile/meteor'
import { connectedTools } from '../profile/integration-hooks.mjs'
import { routeHasNoModel } from '../interview/core.mjs'
import { openBoardsOnNewSlate } from '../personal/open-slate.mjs'
import { principalFromUser } from '../actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../api-token-core.mjs'
import { START_WORDS, StartError } from '../../imports/api/common/start-interview.mjs'
import { TILE_WORDS } from '../../imports/api/common/personal-tiles.mjs'
import { TILE_RATE_LIMITS } from '../actions/start-tiles.mjs'
import { createStartInterview } from './interview-core.mjs'
import { servedHere } from '../design/meteor'
import { designContext } from '../exec/design-draft.mjs'
import { createPersonalTiles } from './tiles-core.mjs'
import { createTalkBuild } from './talk-build.mjs'
import { onTerminate, ROLLOUT } from '../shutdown.mjs'
import { textTalk } from './text-talk-meteor'
import { addressHash } from '../metering/address-store-meteor'
import { createSiteReader } from '../common/site-reader.mjs'
import { resolvePresentationSlate } from '../methods/creative-slates'
import { applyAddComponent } from '../actions/component-add-op.mjs'
import { growthStep } from '../growth/meteor.js'
import { personalizationOn } from '../../imports/api/common/personal-facts.mjs'
import { factsForIdeas } from '../../imports/api/common/personal-ideas.mjs'
import { boardNamesSlate, componentPlacing } from '../../imports/api/common/component-add.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { EMPTY_BOARD, stillEmpty } from './asked-board.mjs'

const FEATURE = 'start.interview'
// A guest's build is metered under start.build (the guest allowance), a signed-in person's under personal.build.
const buildFeature = (user) => (user?.isAnonymous ? 'start.build' : 'personal.build')
const userFields = { fields: { _id: 1, isAnonymous: 1, emails: 1, orgId: 1 } }
const loadUser = (userId) => Meteor.users.findOneAsync({ _id: userId }, userFields)

// One turn, or one build, at a time per person: released when it ends (or after the time it may take: a build
// drafts up to four boards, each with a retry).
function lockOn(field, ms) {
  return async (userId) => {
    const now = Date.now()
    const acquired = await Meteor.users.updateAsync({ _id: userId, $or: [{ [field]: { $exists: false } }, { [field]: { $lte: now } }] }, { $set: { [field]: now + ms } })
    if (!acquired) return null
    return () => Meteor.users.updateAsync({ _id: userId, [field]: now + ms }, { $unset: { [field]: true } })
  }
}

// A refusal from the meter or the drafting (a Meteor.Error), as the action's or the method's refusal: its own code and
// words with a status the registry keeps. The drafting's words were written for the board builder ("Sign in to use
// AI.", "...enable workshop generation..."): on a tile they read in the tile's words instead.
const STATUS = { busy: 409, 'sign-in': 403, guest: 403, 'draft-unavailable': 409, 'ai-unavailable': 409, 'invalid-brief': 422, 'invalid-format': 422 }
const DRAFT_WORDS = { 'ai-unavailable': TILE_WORDS.buildOff, 'invalid-brief': TILE_WORDS.buildFailed, 'invalid-format': TILE_WORDS.buildFailed }
function asRefusal(error, words = {}) {
  if (!(error instanceof Meteor.Error)) return error
  const code = String(error.error || 'unavailable').replace(/-/g, '_')
  return Object.assign(new Error(words[error.error] || error.reason || error.message), { status: STATUS[error.error] ?? 402, code, ...(error.details && { details: error.details }) })
}
const refusing = (fn, words) => async (...args) => {
  try { return await fn(...args) } catch (error) { throw asRefusal(error, words) }
}
// A guest where no meter runs (so no guest allowance) reads the start page's own words, not the board builder's.
async function allowedFor(user, feature, sameUse = null) {
  const refusal = await aiRefusal(user, feature, { sameUse })
  if (!refusal) return
  const message = refusal.code === 'guest' && user?.isAnonymous && refusal.message === COPY.guestAI ? START_WORDS.guestOnly : refusal.message
  throw Object.assign(new Error(message), { status: refusal.code === 'guest' ? 403 : 402, code: refusal.code, details: aiRefusalDetails(refusal) })
}

/** The tiles over the app's collections. `shared` is mount.js's deps (save core, library, operation runs). */
export function createAppStartTiles(shared) {
  const tiles = createPersonalTiles({
    tiles: PersonalTiles.rawCollection(),
    loadUser,
    profile: profileStore,
    newId: () => Random.id(),
    allowed: (user, of) => allowedFor(user, buildFeature(user), of),
    lock: lockOn('startTileAvailableAt', 300000),
    // one build is one metered action, whatever number of boards it drafts (each board's estimate set aside)
    run: refusing((user, fn, of) => runAIAction({ feature: buildFeature(user), userId: user._id, sameUse: of, estimateMicros: (ESTIMATES['personal.build'] ?? 5000) * 4, allOrNothing: true }, fn)),
    draft: refusing((input) => draftForTile(input), DRAFT_WORDS),
    partMade,
    library: { saveMade: (principal, input) => shared.library.saveMade(principal, input) },
    connectedTools: (userId) => connectedTools(userId),
    open: ({ principal, itemIds, name, key }) => openBoardsOnNewSlate({ deps: shared, principal, itemIds, name, key }),
    // /new shows the start page to a person who keeps tiles (first-slate-route.mjs): how many, on their account
    marker: (userId, count) => Meteor.users.updateAsync({ _id: userId }, count > 0 ? { $set: { 'profile.startTiles': count } } : { $unset: { 'profile.startTiles': true } }),
    // the first change a talk on the start page made (growth tick 61)
    event: ({ _id: userId }, step, kind = null) => growthStep(userId, step, kind),
  })
  startTiles = tiles
  sharedDeps = shared
  talkBuild = createAppTalkBuild(shared)
  return tiles
}

let startTiles = null
let talkBuild = null
let sharedDeps = null

// The start conversation's slate (slate mode): one the person may edit, opened by firstSlate.open (options.startTalk).
async function talkOf(user, shareId) {
  const access = await resolvePresentationSlate(shareId, user._id).catch(() => null)
  // the talk is its owner's (who typed the words on /new): an editor they invited gets Ask Slatebox as usual
  if (!access?.canEdit || access.slateBase?.userId !== user._id) return null
  const talk = access.slateBase?.options?.startTalk
  // openedAt: when the slate was made, for the time to its first change (talk-build.mjs)
  return talk && typeof talk === 'object' && talk.v === 1 ? { ...talk, openedAt: access.slateBase?.created ?? null } : null
}
// How a slate of theirs with a start conversation was left by its build: in the trash too (it is out of the slates there); null once it is
// gone for good, or is no talk. Where the build stands and how many boards there are, nothing else of it: no words, no notes.
const LEFT = ['options.startTalk.v', ...['state', 'added', 'placing', 'fallback', 'workedAt'].map((part) => `options.startTalk.${part}`), 'creative.model', 'boards']
const leftIn = (under = '') => ({ fields: Object.fromEntries(LEFT.map((field) => [under + field, 1])) })
async function leftOf(user, shareId) {
  const mine = { shareId, userId: user._id }
  const slate = await Slates.findOneAsync(mine, leftIn()) ?? (await SlateTrash.findOneAsync(mine, leftIn('slate.')))?.slate
  const talk = slate?.options?.startTalk
  return talk?.v === 1 ? { talk, boards: Number(isBoard(slate.creative)) + furtherBoards(slate).length } : null
}
/**
 * A board on a start conversation's slate with no agent call and nothing metered, added beside the slate's notes as add_component
 * adds one (the page draws it live: the conversation revision moves by one): the board they plainly asked for, with no card, when the
 * meter refused them or the agent gave no answer (asked-board.mjs).
 * Once per talk (options.startTalk.fallback). → whether a board was added.
 */
async function addEmptyBoard(user, shareId, workshop) {
  if (!sharedDeps) throw Object.assign(new Error('Building is not ready yet. Try again in a moment.'), { status: 409, code: 'unavailable' })
  const talk = await talkOf(user, shareId)
  if (!talk) throw Object.assign(new Error('This slate is unavailable.'), { status: 404, code: 'not_found' })
  if (talk.fallback) return false
  const slate = (await sharedDeps.resolveSlateForUser(shareId, user._id))?.slate
  if (!slate) throw Object.assign(new Error('This slate is unavailable.'), { status: 404, code: 'not_found' })
  if (slateBoards(slate).length) return false
  const principal = principalFromUser(user, API_TOKEN_SCOPES)
  await sharedDeps.saveCore.save({
    slateId: slate._id,
    actor: principal,
    source: 'operations',
    conditions: { userId: slate.userId, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, principal.userId) },
    build(current) {
      const made = componentPlacing(current, workshop)
      return { set: { ...made.set, ...boardNamesSlate(current, workshop) }, inc: { nativeConversationRevision: 1 } }
    },
  })
  await setTalk(shareId, { fallback: EMPTY_BOARD })
  return true
}
// Whether a talk's plan is built, or being built now (a build whose server went away holds no lock any more).
const builtOf = async (user, talk) => talk?.state === 'built' || Boolean(talk?.building
  && await Meteor.users.findOneAsync({ _id: user._id, startTileAvailableAt: { $gt: Date.now() } }, { fields: { _id: 1 } }))
// where: what must still be so of the talk for the change to be made
const setTalk = (shareId, patch, where = {}) => Slates.updateAsync({ shareId, 'options.startTalk.v': 1, ...where },
  { $set: Object.fromEntries(Object.entries(patch).map(([key, value]) => ['options.startTalk.' + key, value])) })
// The sites a person named, read for the agent (settings.start.siteReader: on, the hosts a talk, the reads a day;
// SLATEBOX_SITE_READER=off turns reading off, as a self-host may).
// The day's read counts are kept in Mongo, so every app server (prod runs several) counts the same reads: a person or
// an address gets its cap once, not once per server. Keys are hashed, an address's with this server's key (no address is
// stored: metering/address-store.mjs); each row goes after two days.
const SiteReadCounts = new Mongo.Collection('siteReadCounts')
const countId = async (key) => `${key.slice(0, 10)}|${key.slice(10, 19) === '|address|' ? await addressHash('site-reads', key) : createHash('sha256').update(key).digest('hex').slice(0, 32)}`
const mongoCounter = {
  async take(key, cap) {
    const _id = await countId(key)
    const bump = () => SiteReadCounts.rawCollection().findOneAndUpdate(
      { _id },
      { $inc: { n: 1 }, $setOnInsert: { expiresAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000) } },
      { upsert: true, returnDocument: 'after', includeResultMetadata: false },
    )
    // two servers inserting the same new row at once: one wins, the other increments it
    const row = await bump().catch((error) => (error?.code === 11000 ? bump() : Promise.reject(error)))
    const n = row?.value?.n ?? row?.n ?? 1
    if (n <= cap) return true
    await SiteReadCounts.rawCollection().updateOne({ _id }, { $inc: { n: -1 } })
    return false
  },
  async give(key) {
    await SiteReadCounts.rawCollection().updateOne({ _id: await countId(key), n: { $gt: 0 } }, { $inc: { n: -1 } })
  },
}
export const siteReader = createSiteReader({ counter: mongoCounter, settings: () => (process.env.SLATEBOX_SITE_READER === 'off' ? { enabled: false } : Meteor.settings?.start?.siteReader) })

const event = (user, step, kind = null) => growthStep(user._id, step, kind)

/** Building a start conversation's plan on its slate (server/start/talk-build.mjs), over the app's collections. */
function createAppTalkBuild(shared) {
  return createTalkBuild({
    loadUser,
    talkOf,
    allowed: (user, shareId) => allowedFor(user, buildFeature(user), `talk-${shareId}`),
    unkept: (user, stays) => giveBackUnkept(meterIo, { feature: buildFeature(user), day: `user:${user._id}:${dayKey(Date.now())}`, stays }, Date.now()),
    leftOf,
    lock: lockOn('startTileAvailableAt', 300000),
    run: refusing((user, fn, shareId) => runAIAction({ feature: buildFeature(user), userId: user._id, sameUse: `talk-${shareId}`, estimateMicros: (ESTIMATES['personal.build'] ?? 5000) * 2, allOrNothing: true }, fn)),
    draft: refusing((input) => draftForTile(input), DRAFT_WORDS),
    partMade,
    library: { saveMade: (principal, input) => shared.library.saveMade(principal, input) },
    connectedTools: (userId) => connectedTools(userId),
    fill: (principal, input) => shared.toolBoards.fill(principal, input),
    // add_component on this slate, as an agent's would: placed beside everything already there
    async addBoard({ principal, shareId, itemId, key }) {
      const slate = (await shared.resolveSlateForUser(shareId, principal.userId))?.slate
      if (!slate) throw Object.assign(new Error('This slate is unavailable.'), { status: 404, code: 'not_found' })
      const plan = { message: 'Built from your start conversation.', operations: [{ kind: 'add_component', library: { itemId }, expectedRevision: slate.revision ?? 0 }] }
      const { body } = await applyAddComponent(principal, { shareId, plan }, { deps: shared, mode: 'save', now: Date.now, idempotencyKey: key, resource: slate, takesPlace: stillEmpty })
      return { boardId: body.boardId }
    },
    setTalk,
    nameSlate: async (shareId, { userId, was, name }) => Boolean(was) && name !== was && await Slates.updateAsync({ shareId, userId, 'options.name': was, 'options.startTalk.v': 1 }, { $set: { 'options.name': name } }) === 1,
    emptyBoard: ({ user, shareId, workshop }) => addEmptyBoard(user, shareId, workshop),
    async facts(user) {
      if (user.isAnonymous) return ''
      if (!personalizationOn(await profileStore.getSettings(user._id))) return ''
      return factsForIdeas((await profileStore.forPrompt(user._id)) || '')
    },
    event,
  })
}

const interview = createStartInterview({
  loadUser,
  profile: profileStore,
  connectedTools: (userId) => connectedTools(userId),
  surfaceOff: (userId) => surfaceOffFor({ feature: FEATURE, userId }),
  // No model answers the surface on this server (no route, or its provider has no key yet): said before the meter.
  async modelMissing(userId) {
    const route = await resolveRequestConnection({ feature: FEATURE, userId, request: { tools: true } }).catch(() => null)
    return routeHasNoModel(route)
  },
  allowed: (user) => allowedFor(user, FEATURE),
  lock: lockOn('startTurnAvailableAt', 60000),
  // the meter's own refusal (a Meteor.Error) reaches the page as it is, so the talk shows its way on (PayNotice)
  run: (userId, fn) => runAIAction({ feature: FEATURE, userId, allOrNothing: true }, fn),
  nothingMade: markNothingMade,
  request: (opts) => withHeldFiles(opts, req),
  // files attached to a message: theirs, and of the talk's slate (none on the start page: bound at their first use on a slate)
  files: {
    async claim(user, shareId, ids) {
      const slate = shareId ? (await resolvePresentationSlate(shareId, user._id))?.slateBase : null
      return messageFiles.claim({ userId: user._id, slateId: slate?._id ?? null, ids })
    },
    open: messageFiles.open,
  },
  // whether this design is made from a finished page (server/design/ready): then its name alone is enough to begin
  madeReady: (design) => Boolean(servedHere(designContext(design, design.words))),
  siteReader,
  // slate mode: write access to the slate, and the plan kept on it (never taken back from the page)
  talk: {
    canWrite: async (user, shareId) => Boolean(await talkOf(user, shareId)),
    // a file was read in this talk: what is made from its plan opens no address the person did not write (exec/addresses.mjs)
    readsFiles: async (user, shareId) => { await setTalk(shareId, { fromFiles: true }) },
    fromFiles: async (user, shareId) => (await talkOf(user, shareId))?.fromFiles === true,
    async savePlan(user, shareId, { plan, summary, turns }) {
      // (an answer that comes once Build it is pressed, after Stop or from another tab, changes nothing of what is built)
      const talk = await talkOf(user, shareId)
      if (await builtOf(user, talk)) return
      await setTalk(shareId, { plan, summary, planAt: new Date() }, { 'options.startTalk.state': { $ne: 'built' }, 'options.startTalk.building': talk?.building ?? null })
      growthStep(user._id, 'start-plan')
      void turns
    },
    event(user, step, sites) {
      if (step === 'start-site' && sites?.length) growthStep(user._id, 'start-site')
    },
    // the board they asked for, with no card, on this slate
    // (nor once what they planned is built: the answer came too late)
    built: async (user, shareId) => builtOf(user, await talkOf(user, shareId)),
    emptyBoard: (user, shareId, workshop) => addEmptyBoard(user, shareId, workshop),
  },
  tiles: {
    full: (userId) => startTiles.full(userId),
    revisable: (principal, tileId) => startTiles.revisable(principal, tileId),
    saveFromTalk: (principal, talk) => startTiles.saveFromTalk(principal, talk),
  },
})

const said = (error) => {
  if (error instanceof Meteor.Error) return error
  if (error instanceof StartError || (Number.isInteger(error?.status) && typeof error?.code === 'string')) return new Meteor.Error(error.code, error.message, error.details)
  console.error('[start]', error?.code || error?.message)
  return new Meteor.Error('unavailable', 'The talk could not continue. Try again.')
}

async function answerTurn(call, input) {
  const user = call.userId ? await loadUser(call.userId) : null
  // the address counts site reads per network (settings.start.siteReader.perAddressPerDay); never one the page sends
  const principal = user ? { ...principalFromUser(user, API_TOKEN_SCOPES), address: call.connection?.clientAddress || null } : null
  // a talk on a slate (slate mode) only while the switch is on: off, nothing is read and no agent turn is spent
  if (input?.shareId !== undefined && input?.shareId !== null && !(await textTalk.on())) throw new Meteor.Error('turned-off', 'Talking a new slate through is off right now. Reload the page to use Ask Slatebox.')
  try { return await interview.turn(principal, input) } catch (error) {
    if (input?.shareId && user && !wasStopped()) growthStep(user._id, 'start-fallback')
    throw said(error)
  }
}

Meteor.methods({
  // The person's answer: the agent's next question, or its plan (kept as their tile). A guest's account is enough.
  async [CONSTANTS.methods.start.interview.turn](input) {
    // (the agent thinks for up to a minute: the page's saves don't wait behind it. Its next message does: after Stop they send another one at once)
    this.unblock()
    // (input.ask: the name its page can stop it by, metering/left-asks.mjs; what they send after Stop begins at once)
    return oneAtATime(`start turn ${this.connection?.id ?? this.userId}`, () => stoppable({ userId: this.userId, ask: input?.ask }, () => untilStopped(() => answerTurn(this, input))))
  },
  // Build it, on a start conversation's slate: its components drafted and added there, and the drawing's brief back to the page.
  async [CONSTANTS.methods.start.talk.build](input) {
    // (a build takes up to a minute, the same press sent again waits as long: the page's saves and its chat don't wait behind it)
    this.unblock()
    const user = this.userId ? await loadUser(this.userId) : null
    const principal = user ? principalFromUser(user, API_TOKEN_SCOPES) : null
    if (!talkBuild) throw new Meteor.Error('unavailable', 'Building is not ready yet. Try again in a moment.')
    try { return await talkBuild.build(principal, { shareId: input?.shareId, auto: input?.auto === true, ask: input?.ask }) } catch (error) { throw said(error) }
  },
})

// (it answers its pages for up to 7 s after the signal and ends 8 s after it: shutdown.mjs ROLLOUT; `meteor run` waits for nothing: main.js)
onTerminate(() => talkBuild?.stop(Meteor.isProduction ? ROLLOUT.holdMs + ROLLOUT.spreadMs : 0))

// A person's calls, per minute (start.interview.turn, build and rebuild are also AI methods: metering/limits.mjs).
for (const [name, count] of Object.entries({ ...TILE_RATE_LIMITS, [CONSTANTS.methods.start.talk.build]: 6 })) {
  DDPRateLimiter.addRule({ type: 'method', name, userId: (userId) => Boolean(userId) }, count, 60000)
}

Meteor.startup(async () => {
  try {
    await PersonalTiles.rawCollection().createIndex({ userId: 1, usedAt: -1 })
    await SiteReadCounts.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  } catch (error) {
    console.error('[start] indexes', error?.message)
  }
})
