import { interestSummary } from '../../imports/api/common/onboarding-interests.mjs'
import { proBreakdown } from './pro-summary.mjs'
import campaignActivity from './campaigns.mjs'
// The Meteor side of the growth funnel (funnel-core.mjs): its three collections, the browser's
// visit report (growth.visit) and opt-out (growth.forget), the hooks other server code calls when a
// step happens (growthStep), and the admin Growth page's read (admin.growth). Slatebox Cloud only:
// on a self-hosted server (or without the Cloud license) browsers are told it is off, the methods
// answer nothing and nothing is written.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { check, Match } from 'meteor/check'
import CONSTANTS from '../../imports/api/common/constants'
import { ownsTeam } from '../common/team-person'
import { Organizations, ProviderKeys, SlateAccess, SlatePresentations, Slates, WalletLedger } from '../../imports/api/common/models'
import { createdVisual, savedVisual } from '../tips/visuals.mjs'
import { firstGraphic } from '../tips/series.mjs'
import { installTips } from '../tips/meteor'
import { activatingSave, activatedRead, createActivation, createAgentSlates, ensureAgentSlateIndexes } from './adoption-core.mjs'
import { AGENT_MADE_FIELD } from '../../imports/api/common/agent-made.mjs'
import { SAVE_CARD_STEPS, readSaveCardKind, saveCardMethodDone, VIEWER_ANONYMOUS_STEPS, viewerStepKind, JOINER_ANONYMOUS_STEPS, joinerStepKind, DRAW_STEPS, LIBRARY_STEPS, LIVE_ENTRY_STEPS, PAY_CLOSE_STAGES, libraryStepKind, PAY_PLANS, STARTER_STEPS, cleanLabel, liveEntryKind, growthOn, paySurface, probeFromHeaders, teammateReasonKind } from '../../imports/api/common/growth.mjs'
import { cloudOn } from '../cloud-lock-meteor'
import { isInstanceAdmin } from '../permissions'
import { createDailyOnce, createGrowthFunnel, ensureGrowthIndexes, growthSummary, SUMMARY_WEEKS } from './funnel-core.mjs'
import { SIGNUP_SERVICES, createSignupKeys } from './signup-keys.mjs'
import { loadMasterKey } from '../metering/vault.mjs'
import { FoundUsProblem, createFoundUs } from './found-us-core.mjs'
import { createTogether, ensureTogetherIndexes } from './together-core.mjs'
import { NEW_PEOPLE_STEPS } from '../../imports/api/common/new-people.mjs'
import { OWN_STEPS, ownCounted } from '../../imports/api/common/own-counts.mjs'
import { cleanBreak } from '../../imports/api/common/page-errors.mjs'
import { createOwnCounting } from './own-counting.mjs'
import { ownReadout, ownSince } from './own-readout.mjs'
import { selfHosted } from '../../imports/api/common/own-keys.mjs'
import { isStudentAnywhere } from '../../imports/api/common/classroom.mjs'
import { isStaff } from '../metering/staff.mjs'

const GrowthEvents = new Mongo.Collection('growthEvents')
const GrowthDays = new Mongo.Collection('growthDays')
const GrowthPeople = new Mongo.Collection('growthPeople')
const events = GrowthEvents.rawCollection()
const days = GrowthDays.rawCollection()
const people = GrowthPeople.rawCollection()
// one row per person who signed up, by keyed hashes of their identities (signup-keys.mjs), so a deleted and remade
// account is one sign-up, not two
const GrowthSignups = new Mongo.Collection('growthSignups')
const signups = GrowthSignups.rawCollection()
const signupKeysOf = createSignupKeys(loadMasterKey()?.key)
const SIGNUP_FIELDS = { emails: 1, ...Object.fromEntries(SIGNUP_SERVICES.map((service) => [`services.${service}.id`, 1])) }
const GrowthTogether = new Mongo.Collection('growthTogether')
const togetherRooms = GrowthTogether.rawCollection()
const raw = (collection) => collection.rawCollection()
const LIVE = ['active', 'trialing', 'past_due']

const on = () => cloudOn() && growthOn(Meteor.settings)
// a self-hosted server counts what own-counts.mjs says, for its own administrators, and nothing else of this file
const own = () => selfHosted(Meteor.settings) && ownCounted(Meteor.settings)

// Browsers learn at start whether to report at all (Meteor sends settings.public to every browser).
if (Meteor.settings.public && typeof Meteor.settings.public === 'object') {
  Meteor.settings.public.growth = { on: on() }
  if (selfHosted(Meteor.settings)) Meteor.settings.public.growth.own = own()
}

// the save core's event log (server/slate-save.js SlateEvents), read here without importing the save core (it imports this)
const slateEvents = () => Slates.rawDatabase().collection('slateEvents')

const exists = async (collection, filter) => Boolean(await raw(collection).findOne(filter, { projection: { _id: 1 } }))

const io = {
  welcome: (...args) => tips.queueWelcome(...args),
  // where the account first came from (funnel-core keepFirstTouch): a top-level field, so it outlives a guest
  // signing up (users.identify sets the profile, never this), set once; never published to browsers
  async keepFirstTouch(userId, touch) {
    const users = Meteor.users.rawCollection()
    await users.updateOne({ _id: userId, firstTouch: { $exists: false } }, { $set: { firstTouch: touch } })
    if (touch.probe) await users.updateOne({ _id: userId, 'firstTouch.probe': { $ne: true } }, { $set: { 'firstTouch.probe': true } })
  },
  // the first thing the account made (funnel-core made: its kind and template, never its content), set once
  async keepFirstMade(userId, first) {
    await Meteor.users.rawCollection().updateOne({ _id: userId, firstMade: { $exists: false } }, { $set: { firstMade: first } })
  },
  // the account's oldest slate, only what firstMadeOf reads (a first slate made before its funnel row existed)
  async firstSlate(userId) {
    return raw(Slates).findOne({ userId }, { sort: { created: 1 }, projection: { _id: 0, 'options.firstRun.key': 1, 'libraryOrigin.itemId': 1, 'library.mode': 1, 'creative.model.kind': 1 } })
  },
  async forgetFirstTouch(userId) {
    await tips.forget(userId)
    await Meteor.users.rawCollection().updateOne({ _id: userId }, { $unset: { firstTouch: '', firstMade: '' } })
  },
  // whether an account is one of the new people the overview shows (funnel-core bumpNew): whom the other counts leave out, this one does too
  async isNewPerson(userId) { const who = await countedPerson(userId); return Boolean(who) && !who.probe },
  async account(userId) {
    return Meteor.users.rawCollection().findOne({ _id: userId }, { projection: { createdAt: 1, isAnonymous: 1, 'classroom.student': 1 } })
  },
  // the account's sign-up identities, hashed (signup-keys.mjs); [] without the server's key or the account
  async signupKeys(userId) {
    const user = await Meteor.users.rawCollection().findOne({ _id: userId }, { projection: SIGNUP_FIELDS })
    return user ? signupKeysOf(user) : []
  },
  // the library courses an account started and the stops it reached (funnel-core.mjs catchUpCourses): read only, by
  // the enrollments' indexed userId and guestId; the learn side is read when called (it imports this file)
  async courseReached(userId) {
    const { learn } = await import('../learn/meteor.js')
    return learn.enrollments?.reachedStops ? learn.enrollments.reachedStops(userId) : []
  },
  // what an account has done so far: read only, by indexed fields, one row each at most
  async state(userId) {
    const user = await Meteor.users.rawCollection().findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, 'pro.status': 1 } })
    if (!user) return null
    const owner = Boolean(user.orgId && (await ownsTeam(userId, user.orgId)))
    const [slate, activated, sharedSlate, namedGrant, published, teammate, business, topup, ownKey] = await Promise.all([
      exists(Slates, { userId }),
      // activated (growth.mjs ACTIVATION_STEPS): a slate of theirs they changed by hand (adoption-core activatedRead): its
      // notes, leaving ACTIVATED_NOTES or more, or a board's cards; never a board the server or an agent drew
      activatedRead({ slates: raw(Slates), events: slateEvents(), userId }),
      // a new slate is private (private-slate-document.mjs): public or unlisted is a choice to share
      exists(Slates, { userId, $or: [{ 'options.isPublic': true }, { 'options.isUnlisted': true }] }),
      exists(SlateAccess, { owningUserId: userId, type: 'private' }),
      exists(SlatePresentations, { userId, isPublished: true }),
      owner ? exists(Meteor.users, { orgId: user.orgId, _id: { $ne: userId } }) : false,
      owner ? exists(Organizations, { _id: user.orgId, 'business.status': { $in: LIVE } }) : false,
      exists(WalletLedger, { walletId: { $in: [`user:${userId}`, ...(owner ? [`org:${user.orgId}`] : [])] }, type: 'topup' }),
      exists(ProviderKeys, { $or: [{ ownerType: 'user', ownerId: userId }, ...(owner ? [{ ownerType: 'org', ownerId: user.orgId }] : [])] }),
    ])
    return {
      slate,
      activated,
      share: sharedSlate || namedGrant || published,
      invite: teammate,
      paid: { business, pro: LIVE.includes(user.pro?.status), topup, ownkey: ownKey },
    }
  },
}

export const growth = createGrowthFunnel({ events, days, people, signups, io, on })

/** Whom the counts below are about: { source, campaign, probe }, or null for a student, however they joined, and for Slatebox's own people. */
async function countedPerson(userId) {
  const user = await Meteor.users.rawCollection().findOne({ _id: userId }, { projection: { emails: 1, isAnonymous: 1, isDisabled: 1, firstTouch: 1, 'classroom.student': 1, 'teams.role': 1, 'teams.disabled': 1 } })
  if (!user || isStudentAnywhere(user)) return null
  // Slatebox's own people make films all day; what they make says nothing about anybody else
  if (on()) {
    const { meterSettings } = await import('../metering/meteor')
    if (isStaff(user, (await meterSettings().catch(() => null))?.staffDomains || [])) return null
  }
  const probe = user.firstTouch?.probe === true || (!user.isAnonymous && (user.emails || []).some((entry) => /\.invalid$/i.test(String(entry?.address || ''))))
  return { source: user.firstTouch?.source ?? null, campaign: user.firstTouch?.campaign ?? null, probe }
}

// What every server counts for itself (own-counting.mjs): totals by day. A self-hosted one keeps
// the day totals alone, in its own database: no row per event, and no source (it keeps none).
const ownDays = createGrowthFunnel({ events: { insertOne: async () => {} }, days, people, io: {}, on: own })
const ownCounts = createOwnCounting({
  on: () => on() || own(),
  person: countedPerson,
  async copyOf(shareId, userId) {
    const slate = await raw(Slates).findOne({ shareId, userId }, { projection: { created: 1 } })
    return slate && await exists(SlatePresentations, { slateShareId: shareId, userId }) ? { id: String(slate._id), created: slate.created } : null
  },
  count: (row) => (on() ? growth : ownDays).anonymousStep(row),
  ever: (row) => growth.ever(row),
})
/** A page broke in somebody's browser (server/metrics/connection.js). Never throws, never waits the caller. */
export function growthBroke({ userId = null, broke, headers = {} } = {}) { ownCounts.broke({ userId, how: cleanBreak(broke)?.how, headers }).catch(() => {}) }
/** Admin › Overview's cards of these (own-readout.mjs). */
export async function ownSummary(now) {
  if (!on() && !own()) return { on: false }
  return ownReadout(await days.find({ day: { $gte: ownSince(now) }, step: { $in: [...OWN_STEPS, ...NEW_PEOPLE_STEPS] } }, { projection: { _id: 0, day: 1, source: 1, step: 1, kind: 1, n: 1 } }).toArray(), { now, people: on() })
}

// "How did you hear about Slatebox?" (found-us.mjs, growth tick 44): asked once, right after an account is made. Its
// answer is kept on the account (users.foundUs) and counted as the funnel's side steps found-us and found-us-agent.
export const foundUs = createFoundUs({
  users: Meteor.users.rawCollection(),
  on,
  record: (userId, step, kind) => growth.step({ userId, step, kind }).catch(() => {}),
})

/**
 * A step another part of the server saw happen ('slate', 'share', 'invite'). Never throws, never waits the caller.
 * 'signup' is called on every way an account is made (users.identify, the passkey claim, a guest's paid checkout, a new
 * account from Google, GitHub or Microsoft), so it is also where the account is marked to be asked how it heard about
 * Slatebox (foundUs.ask: Cloud only, once per account, never a student).
 */
export function growthStep(userId, step, kind = null) {
  growth.step({ userId, step, kind }).catch(() => {})
  if (step === 'course-finish') courseReminderFinished(userId, kind)
  if (step === 'share') tips.action(userId, 'Share').catch(() => {})
  if (step === 'signup') foundUs.ask(userId).catch(() => {})
}

/**
 * A slate a person or guest made (server/slate-save.js, the save core's create): the account's first thing made, once
 * (funnel-core made: the writer and the template it started from, never its content). Never throws, never waits.
 */
export function growthMade(userId, row, source = null) {
  growthFormatMade(userId,row)
  if (source === 'infographic' && row?.options?.infographic?.v === 2) tips.action(userId, 'Infographic').catch(() => {})
  growth.made({ userId, row, source }).catch(() => {})
}

// A new owned format may also have come from an agent. Pass only its type
// and slate id to tips. The existing adoption counters keep their own rules.
export function growthFormatMade(userId, row, slateId = row?._id) {
  if (!userId || userId !== row?.userId || !tips.live()) return
  const format = createdVisual(row)
  if (format) tips.action(userId, format, slateId).catch(() => {})
}

/** A guest signed in to an account (users.handOverGuest): the funnel follows the guest into it (funnel-core handOver). */
export function growthHandOver(guestId, memberId) {
  return growth.handOver({ guestId, memberId }).catch(() => false)
}

/**
 * Every save that changed something (server/slate-save.js, the save core's onWrite): when it is a person's or guest's
 * own work that activates the account (adoption-core activatingSave), the funnel's 'activated' step now, not at a later
 * page load. Never throws, never waits the caller.
 */
const activation = createActivation({ on, record: (userId) => growth.step({ userId, step: 'activated' }) })
export function growthSaved(change) {
  activation.saved(change)
  if (tips.live()) {
    const format = savedVisual(change)
    if (format) tips.action(change.slate.userId, format, change.slate._id).catch(() => {})
  }
  if (tips.live() && firstGraphic(change)) tips.action(change.slate.userId, 'Infographic').catch(() => {})
  if (tips.live() && activatingSave(change)) tips.action(change.actor.userId, 'Edit', change.slate._id).catch(() => {})
}

/**
 * A person's canvas took a slate's room token (collaborators.init or .refresh; never a picture's read-only token): when
 * it is the second, different person live on that slate, the funnel's 'together' step, once per slate, counted for the
 * slate's owner (together-core.mjs). { slateId, personKey, member }. Never throws, never waits the caller.
 */
const together = createTogether({
  rooms: togetherRooms,
  on,
  ownerOf: async (slateId) => (await raw(Slates).findOne({ _id: slateId }, { projection: { userId: 1 } }))?.userId ?? null,
  record: ({ ownerId, kind }) => growth.step({ userId: ownerId, step: 'together', kind }),
})
// Agent-made slates and whether a person opened them (adoption-core.mjs): one row per slate an agent made, no account id
const GrowthAgentSlates = new Mongo.Collection('growthAgentSlates')
const agentSlateRows = GrowthAgentSlates.rawCollection()
const tips = installTips({ on, people, signups, agentSlateRows, signupKeysOf, io })
export const courseReminderFinished = (userId, itemId) => tips.action(userId, 'Finish that course', itemId).catch(() => {})
export const courseDraftReady = userId => tips.action(userId, 'Course draft').catch(() => {})
const agentSlates = createAgentSlates({
  rows: agentSlateRows,
  on,
  ownerOf: async (slateId) => (await raw(Slates).findOne({ _id: slateId }, { projection: { userId: 1 } }))?.userId ?? null,
  record: ({ ownerId, step, kind }) => growth.step({ userId: ownerId, step, kind }),
})
export function growthArrive({ slateId, personKey, member = false, userId = null } = {}) {
  // the together signal stays identity-free: the slate and the key only, never the account
  together.arrive({ slateId, personKey, member })
  // { slateId, userId }: the slate's owner or someone else opened an agent-made slate on the canvas (the first other
  // person in counts agent-slate-teammate-joined for the owner)
  agentSlates.opened({ slateId, userId, member })
}

/**
 * An agent made a slate (slate-save.js, after the save core stored it): { slateId, via, ownerId? }. With the owner, the
 * funnel catches up on what the account has now done (its slate; activated once it grows), the steps a person's own
 * save counts. Never throws, never waits the caller.
 */
export function growthAgentSlateMade({ ownerId = null, ...input } = {}) {
  agentSlates.made(input)
  if (ownerId) growth.catchUp(ownerId).catch(() => {})
}

/**
 * An agent's OAuth connection was made for an account (oauth/core.mjs onConnect): { userId, client }. An account made on
 * the consent page to connect an agent gets its people row here (source 'agent', the client as campaign), and its
 * sign-up is counted and asked how it heard about Slatebox, as every other way an account is made. Never throws, never
 * waits the caller.
 */
export function growthAgentDoor({ userId, client = null } = {}) {
  growth.agentDoor({ userId, client })
    .then(({ counted }) => { if (counted.includes('signup')) foundUs.ask(userId).catch(() => {}) })
    .catch(() => {})
}

export const promptThrottle = createDailyOnce()

/**
 * A paid prompt shown or clicked (growth-funnel moments: agent-limit, business-sso, …), by door (via 'app' or 'agent').
 * Never throws, never waits the caller. The meter calls it when it refuses for used-up free agent requests (shown);
 * growth.prompt for the rest. An agent retrying in a loop is refused again and again: the same person, moment and door
 * is recorded once a day per server process (promptThrottle), so a refusal costs no growth write after the first.
 */
export function growthPrompt(userId, moment, stage, offer = null, via = 'app') {
  if (stage === 'shown' && !promptThrottle.fresh(`${userId}|${moment}|${via}`)) return
  growth.prompt({ userId, moment, stage, offer, via }).catch(() => {})
}

/** A top-up was credited to a person's own balance (stripeHooks.js, wallet confirm): it may convert a prompt. */
export function growthTopUp(walletId) {
  const match = /^user:([A-Za-z0-9_-]+)$/.exec(typeof walletId === 'string' ? walletId : '')
  if (match) growthStep(match[1], 'paid', 'topup')
}

/**
 * A pay sheet step the server sees (pay funnel: 'checkout-started' when a Pro or Business session is made,
 * 'checkout-completed' and 'checkout-expired' from the processor's webhook), plan 'pro' | 'business'. Counted under the
 * surface the account last opened that sheet from, once a day. probe: our own probe's session (unlinked-subscriptions.mjs
 * probeBuyer, or the session's metadata probe '1'): recorded but marked, never in the counts. Never throws, never waits
 * the caller.
 */
export function growthPay(userId, step, plan, { probe = false } = {}) {
  growth.payStep({ userId, step, plan, probe: probe === true }).catch(() => {})
}

/** What the growth.prompt action reads (server/actions/growth-prompt.mjs): whether the funnel runs, and the recorder. */
export const growthPrompts = {
  on,
  record: ({ userId, moment, stage, offer = null, via = 'app' }) => growth.prompt({ userId, moment, stage, offer, via }),
}

/** Removes what the funnel kept for an account (with the account; call it before the account is removed: its sign-up identity row is marked to go in 30 days). */
export const forgetGrowthOf = (userId) => growth.forget(userId)

Meteor.methods({
  async [CONSTANTS.methods.growth.visit](input) {
    if (!on()) return { counted: [] }
    return growth.visit({ userId: this.userId || null, input, headers: this.connection?.httpHeaders || {} })
  },
  // Agent starters on a slate (imports/api/common/agent-starters.mjs): shown, or one used, then the agent's own
  // example's preview kept, discarded or abandoned. A side step, once per
  // account, with its kind (the slate's origin, or the starter's id). Counted only for an account the beacon reported.
  async [CONSTANTS.methods.growth.starter](input) {
    if (!on() || !this.userId || !input || typeof input !== 'object') return false
    // and what became of the agent's own example's preview (shown, then kept, discarded, left waiting when the page went)
    // and an example that failed its first try (growth tick 60): kind '<board>.<reason>.<what showed>'
    // and Make your own slate on a ready-made board left untouched (own-slate-step.mjs): kind the board's firstRun key
    const step = { shown: 'starter-shown', used: 'starter-used', previewed: 'preview-shown', kept: 'preview-kept', discarded: 'preview-discarded', abandoned: 'preview-abandoned', failed: 'example-failed', ownShown: 'own-slate-shown', ownUsed: 'own-slate-used', ownDismissed: 'own-slate-dismissed' }[input.step]
    if (!STARTER_STEPS.includes(step)) return false
    return growth.step({ userId: this.userId, step, kind: cleanLabel(input.kind) })
  },
  // Slatebox Live's ways in (growth tick 46): a way in seen ({ step: 'seen', entry }) or pressed ({ step: 'opened', entry }).
  // Once per account per entry (funnel-core); a known entry only (LIVE_START_ENTRIES). Counted only for an account the
  // beacon reported, like every side step.
  async [CONSTANTS.methods.growth.live](input) {
    if (!on() || !this.userId || !input || typeof input !== 'object') return false
    const step = { seen: 'live-seen', opened: 'live-opened' }[input.step]
    const entry = liveEntryKind(input.entry)
    if (!LIVE_ENTRY_STEPS.includes(step) || !entry) return false
    return growth.step({ userId: this.userId, step, kind: entry })
  },
  // "Bring a teammate" on screen (growth tick 53): { step: 'shown', reason: 'kept' | 'notes' }. Once per account (funnel-core),
  // a known reason only (TEAMMATE_REASONS). Counted only for an account the beacon reported, like every side step.
  // And { step: 'agent-copied', slateId, how: 'copy' | 'send' } (agent-slate-share-loop): the owner copied or sent the
  // edit link from "Made by <agent> for you"; counted once per slate, only on the caller's own agent-made slate.
  async [CONSTANTS.methods.growth.teammate](input) {
    if (!on() || !this.userId || !input || typeof input !== 'object') return false
    if (input.step === 'agent-copied') {
      if (typeof input.slateId !== 'string' || !input.slateId || input.slateId.length > 128) return false
      // the page knows the slate's options.id; the row is kept under the slate's own _id (slate-save.js)
      const slate = await raw(Slates).findOne({ $or: [{ _id: input.slateId }, { 'options.id': input.slateId }] }, { projection: { userId: 1, [`options.${AGENT_MADE_FIELD}`]: 1 } })
      if (!slate || slate.userId !== this.userId || typeof slate.options?.[AGENT_MADE_FIELD] !== 'string') return false
      return agentSlates.copied({ slateId: String(slate._id), ownerId: this.userId, how: input.how === 'send' ? 'send' : 'copy' })
    }
    if (input.step !== 'shown') return false
    const reason = teammateReasonKind(input.reason)
    if (!reason) return false
    return growth.step({ userId: this.userId, step: 'teammate-shown', kind: reason })
  },
  // The guest save card (save-v2, growth.mjs SAVE_CARD_STEPS): { step: 'shown' | 'outcome' | 'method', kind }, a known
  // kind only. A guest's own report (a member has saved), except a method's done, which only the saved account can say
  // (saveCardMethodDone: a member, never a guest); once per account per step and kind (funnel-core).
  async [CONSTANTS.methods.growth.saveCard](input) {
    if (!on() || !this.userId || !input || typeof input !== 'object') return false
    const step = { shown: 'save-card-shown', outcome: 'save-card-outcome', method: 'save-card-method' }[input.step]
    if (!SAVE_CARD_STEPS.includes(step) || !readSaveCardKind(step, input.kind)) return false
    const user = await Meteor.users.findOneAsync({ _id: this.userId }, { fields: { isAnonymous: 1 } })
    const done = step === 'save-card-method' && saveCardMethodDone(input.kind)
    if (done ? user?.isAnonymous !== false : user?.isAnonymous !== true) return false
    return growth.step({ userId: this.userId, step, kind: input.kind })
  },
  // A library item's page opened ({ step: 'open', kind }) or a copy made from it ({ step: 'copy', kind }), kind
  // '<screen>-<item kind>' (growth tick 56: how many phone visitors open a library item and get their own copy). An
  // account's once per step and kind; a visitor with no account by the day, under the source their browser remembers.
  async [CONSTANTS.methods.growth.library](input) {
    if (!on() || !input || typeof input !== 'object') return false
    const step = { open: 'library-open', copy: 'library-copy' }[input.step]
    const kind = libraryStepKind(input.kind)
    if (!LIBRARY_STEPS.includes(step) || !kind) return false
    if (this.userId) return growth.step({ userId: this.userId, step, kind })
    return growth.anonymousStep({ step, kind, source: cleanLabel(input.source), campaign: cleanLabel(input.campaign ?? ''), probe: input.probe === true, headers: this.connection?.httpHeaders || {} })
  },
  // A diagram link opened ({ step: 'open' }), and Edit or Share pressed on it ('edit', 'share'): growth.mjs DRAW_STEPS. The
  // step and where the browser first came from, never anything of the diagram. An account's once per step; a visitor with
  // no account by the day.
  async [CONSTANTS.methods.growth.drawLink](input) {
    if (!on() || !input || typeof input !== 'object') return false
    const step = { open: 'draw-open', edit: 'draw-edit', share: 'draw-share' }[input.step]
    if (!DRAW_STEPS.includes(step)) return false
    if (this.userId) return growth.step({ userId: this.userId, step })
    return growth.anonymousStep({ step, source: cleanLabel(input.source), campaign: cleanLabel(input.campaign ?? ''), probe: input.probe === true, headers: this.connection?.httpHeaders || {} })
  },
  // The viewer card on someone else's slate (viewer-copy.mjs, growth.mjs VIEWER_STEPS): { step, kind }. shown, clicked and
  // dismissed by a guest or a visitor with no account (by the day, under the source their browser remembers); copy (a copy
  // made: the guest account the copy made) and signup (a saved account, after a copy or a Start) by an account only. An
  // account's once per step and kind (funnel-core); a member never reports the card itself.
  async [CONSTANTS.methods.growth.viewer](input) {
    if (!on() || !input || typeof input !== 'object') return false
    // engaged: the dwell step (20 s on someone else's slate, card or not), kind the surface or 'edit'
    const step = { shown: 'viewer-card-shown', clicked: 'viewer-card-clicked', dismissed: 'viewer-card-dismissed', copy: 'viewer-copy-made', signup: 'viewer-signup', engaged: 'viewer-engaged' }[input.step]
    const kind = step ? viewerStepKind(step, input.kind) : null
    if (!kind) return false
    if (!this.userId) {
      if (!VIEWER_ANONYMOUS_STEPS.includes(step)) return false
      return growth.anonymousStep({ step, kind, source: cleanLabel(input.source), campaign: cleanLabel(input.campaign ?? ''), probe: input.probe === true, headers: this.connection?.httpHeaders || {} })
    }
    const user = await Meteor.users.findOneAsync({ _id: this.userId }, { fields: { isAnonymous: 1 } })
    // a sign-up is a saved account's; everything else the card's own, which only a guest sees
    if ((step === 'viewer-signup') !== (user?.isAnonymous === false)) return false
    return growth.step({ userId: this.userId, step, kind })
  },
  // "Keep what you made here" (joiner-keep.mjs, growth.mjs JOINER_STEPS): { step, kind }. shown, clicked and dismissed by
  // a guest or a visitor with no account (by the day, under the source their browser remembers); kept (the guest account
  // the keep made) and signup (a saved account, after a keep or a Start) by an account only. Once per account per step
  // and kind (funnel-core).
  async [CONSTANTS.methods.growth.joiner](input) {
    if (!on() || !input || typeof input !== 'object') return false
    const step = { shown: 'joiner-card-shown', clicked: 'joiner-card-clicked', dismissed: 'joiner-card-dismissed', kept: 'joiner-kept', signup: 'joiner-signup' }[input.step]
    const kind = step ? joinerStepKind(step, input.kind) : null
    if (!kind) return false
    if (!this.userId) {
      if (!JOINER_ANONYMOUS_STEPS.includes(step)) return false
      return growth.anonymousStep({ step, kind, source: cleanLabel(input.source), campaign: cleanLabel(input.campaign ?? ''), probe: input.probe === true, headers: this.connection?.httpHeaders || {} })
    }
    const user = await Meteor.users.findOneAsync({ _id: this.userId }, { fields: { isAnonymous: 1 } })
    // a sign-up is a saved account's; everything else the card's own, which only a guest sees
    if ((step === 'joiner-signup') !== (user?.isAnonymous === false)) return false
    return growth.step({ userId: this.userId, step, kind })
  },
  // What every server counts for itself (own-counts.mjs): { step, kind?, shareId?, source?, campaign?, probe? }.
  async [CONSTANTS.methods.growth.own](input) {
    return ownCounts.page({ userId: this.userId, input, headers: this.connection?.httpHeaders || {} })
  },
  // The pay sheet (pay funnel): shown, with where it was opened, or closed without paying, with how far the person got
  // (before-account, before-card, after-card, after-error). Pro and Business only; once per account per day per kind (funnel-core).
  async [CONSTANTS.methods.growth.pay](input) {
    if (!on() || !this.userId || !input || typeof input !== 'object') return false
    const step = { shown: 'pay-sheet-shown', closed: 'pay-sheet-closed' }[input.step]
    if (!step || !PAY_PLANS.includes(input.plan)) return false
    const stage = step === 'pay-sheet-closed' ? (PAY_CLOSE_STAGES.includes(input.stage) ? input.stage : null) : null
    if (step === 'pay-sheet-closed' && !stage) return false
    return growth.payStep({ userId: this.userId, step, plan: input.plan, surface: paySurface(input.surface), stage, probe: probeFromHeaders(this.connection?.httpHeaders) })
  },
  // "How did you hear about Slatebox?" (found-us.mjs): the card says it is showing ({ step: 'shown' }: true only for the
  // one card that may show), was put away ({ step: 'skip' }), or the answer ({ step: 'answer', choice, agent?, other? }).
  async [CONSTANTS.methods.growth.foundUs](input) {
    check(input, Match.ObjectIncluding({ step: Match.OneOf('shown', 'skip', 'answer') }))
    if (!this.userId) throw new Meteor.Error('sign-in', 'Sign in first.')
    if (input.step === 'shown') return foundUs.shown(this.userId)
    if (input.step === 'skip') return foundUs.skip(this.userId)
    const { step, ...answer } = input
    try {
      return await foundUs.answer(this.userId, answer)
    } catch (error) {
      if (error instanceof FoundUsProblem) throw new Meteor.Error('invalid-input', error.message)
      throw error
    }
  },
  // The browser sends Do Not Track or Global Privacy Control: forget this account's row (and its sign-up identity row).
  async [CONSTANTS.methods.growth.forget]() {
    if (!this.userId) return false
    return growth.forget(this.userId, { signup: true })
  },
  async [CONSTANTS.methods.admin.growth](options) {
    if (!(await isInstanceAdmin(this.userId))) throw new Meteor.Error('denied', 'Only an administrator of this server can see this.')
    if (!on()) return { on: false }
    if (options?.report === 'courses') {
      const { courseActivity } = await import('./course-activity.mjs')
      const { meterSettings } = await import('../metering/meteor')
      const { staffDomains } = await meterSettings()
      return { on:true, periods:await courseActivity({ db:Meteor.users.rawDatabase(), staffDomains }) }
    }
    const weeks = Number.isInteger(options?.weeks) && options.weeks >= 1 && options.weeks <= 52 ? options.weeks : SUMMARY_WEEKS
    const now = Date.now()
    const since = new Date(now - (weeks + 1) * 7 * 86_400_000).toISOString().slice(0, 10)
    const rows = await days.find({ day: { $gte: since } }).toArray()
    // the live numbers by their honest names (live-readout.mjs): opens of others' slates (not people joining live), and
    // joined live (a second person on the slate at the same time); `joins` stays one release as the old name of opens
    const { liveReadout } = await import('./live-readout.mjs')
    const { GuestViews } = await import('../../imports/api/common/models')
    const { isStaff } = await import('../metering/staff.mjs')
    const { meterSettings } = await import('../metering/meteor')
    const staffDomains = (await meterSettings().catch(() => null))?.staffDomains || []
    const live = await liveReadout({
      views: raw(GuestViews),
      togetherRows: rows,
      now,
      leftOut: async (ids) => {
        const viewers = await Meteor.users.rawCollection().find({ _id: { $in: ids } }, { projection: { emails: 1, isAnonymous: 1, isDisabled: 1, 'classroom.student': 1, 'firstTouch.probe': 1 } }).toArray()
        return new Set(viewers.filter((user) => user.firstTouch?.probe === true || isStaff(user, staffDomains)
          || (user.emails || []).some((entry) => /\.invalid$/i.test(String(entry?.address || '')))).map((user) => user._id))
      },
    }).catch((error) => { console.warn(`growth: live readout not read (${error.message})`); return null })
    // what "Made with Slatebox · Make your own" brings, by the surface it was pressed on (made-with/readout.mjs), with
    // the live numbers the launch watch reads (live.madeWith)
    const { madeWithReadout } = await import('../made-with/readout.mjs')
    if (live) live.madeWith = madeWithReadout(rows, { now })
    // what the viewer card on someone else's slate brings (viewer-readout.mjs): shown, pressed, copies, sign-ups (live.viewerCopy)
    const { viewerCopyReadout } = await import('./viewer-readout.mjs')
    if (live) live.viewerCopy = viewerCopyReadout(rows, { now })
    // links anyone can open and files made, by a person or their agent, and what came of the links (link-readout.mjs): live.sharedLinks
    const { linkReadout } = await import('./link-readout.mjs')
    if (live) live.sharedLinks = linkReadout(rows, { now })
    // what "Keep what you made here" brings (joiner-readout.mjs): shown, pressed, kept, sign-ups, the shared-join links (live.joinerKeep)
    const { joinerReadout } = await import('./joiner-readout.mjs')
    if (live) live.joinerKeep = joinerReadout(rows, { now })
    // A missing or late monitor must never block the ordinary growth funnel.
    const { ownerVisibility } = await import('./visibility.mjs')
    const visibility = await ownerVisibility(this.userId, Meteor.users.rawCollection(),
      Meteor.users.rawDatabase().collection('growthVisibility')).catch(() => {
      console.warn('growth: could not read daily visibility')
      return null
    })
    const emails = await tips.summary(weeks).catch(() => null)
    const summary = growthSummary(rows, { now, weeks })
    const pro = await proBreakdown({users:Meteor.users.rawCollection(),people,since:summary.since,now,
      staff:user=>isStaff(user,staffDomains)}).catch(()=>null)
    const subscriptions = pro?.bySource ?? null
    const signupAccounts = await people.find({ probe: { $ne: true }, 'steps.signup': { $gte: summary.since } },
      { projection: { _id: 0, interests: 1, source: 1, campaign: 1, 'steps.signup': 1, 'steps.activated': 1, 'steps.share': 1 } },
    ).toArray().catch(() => null)
    const onboarding = signupAccounts && interestSummary(signupAccounts)
    const activity = campaignActivity(rows, { since: summary.since, now, subscriptions: pro?.byCampaign, signups: signupAccounts })
    return { on: true, emails, onboarding, ...summary, subscriptions, campaignActivity: activity, ...(live && { live }), ...(visibility && { visibility }) }
  },
})

// one report per page load and one per sign-in; a little more for many tabs, never a flood
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.visit, connectionId: () => true }, 10, 60000)
// and per address, so opening many connections does not multiply it
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.visit, clientAddress: () => true }, 60, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.forget, connectionId: () => true }, 5, 60000)
// the pay sheet opened and closed: a few a minute is plenty
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.pay, connectionId: () => true }, 10, 60000)
// a starter shown and one used per slate opened: a few a minute is plenty
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.starter, connectionId: () => true }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.live, connectionId: () => true }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.teammate, connectionId: () => true }, 10, 60000)
// the save card's shown and outcome: a few a minute per connection
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.saveCard, connectionId: () => true }, 10, 60000)
// a library item opened and a copy made: a few a minute per connection, and per address so many connections do not multiply it
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.library, connectionId: () => true }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.library, clientAddress: () => true }, 60, 60000)
// a diagram link opened, and Edit or Share pressed: the same few a minute
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.drawLink, connectionId: () => true }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.drawLink, clientAddress: () => true }, 60, 60000)
// the viewer card shown, pressed, put away, a copy, a sign-up: a few a minute per connection and per address
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.viewer, connectionId: () => true }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.viewer, clientAddress: () => true }, 60, 60000)
// the joiner card shown, pressed, put away, kept, a sign-up: the same few a minute
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.joiner, connectionId: () => true }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.joiner, clientAddress: () => true }, 60, 60000)
// what every server counts for itself: a few a minute per connection and per address
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.own, connectionId: () => true }, 20, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.own, clientAddress: () => true }, 120, 60000)

// a card shown, a tap or two and a skip: a few a minute is plenty
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.growth.foundUs, connectionId: () => true }, 10, 60000)

// Whether to ask (users.foundUsAsk) travels with the signed-in account, so the card can show on any page right after the
// account is made, including after a sign-in through Google, GitHub or Microsoft that reloads the page. Only that one
// field; the answer itself is never sent back to browsers.
Meteor.publish(null, function foundUsAsk() {
  if (!this.userId || !on()) return this.ready()
  return Meteor.users.find({ _id: this.userId }, { fields: { foundUsAsk: 1 } })
})

Meteor.startup(() => {
  if (!on()) return
  ensureGrowthIndexes({ events, days, people, signups })
    .then(() => growth.backfillSignups())
    .then((made) => { if (made !== null) console.log(`[growth] sign-up identities backfilled: ${made}`) })
    .catch((error) => console.warn(`growth: indexes not made (${error.message})`))
  ensureTogetherIndexes(togetherRooms).catch((error) => console.warn(`growth: together index not made (${error.message})`))
  ensureAgentSlateIndexes(agentSlateRows).catch((error) => console.warn(`growth: agent slate indexes not made (${error.message})`))
})
