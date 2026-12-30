// Growth funnel (imports/api/common/growth.mjs has the rules both sides share): which links bring
// people to Slatebox Cloud, and how far they get. Pure: the Meteor glue (server/growth/meteor.js)
// hands in the collections, the account reads and the Cloud check; the tests hand in fakes.
//
// Three stores, all first-party, in this server's Mongo:
// - events: one raw row per counted step { step, kind, source, campaign, day, week, at }, no account
//   id (nothing reads one there: the people row counts each step once), removed after RAW_TTL_DAYS.
// - days: the aggregate the Growth page reads, one counter per day, source, campaign, step and paid
//   kind. No user id. Kept AGGREGATE_TTL_DAYS.
// - people: one row per counted account { source, campaign, firstDay, steps: { step: day } }, so
//   each step counts once per account. The account's own id, nothing else about them. Removed with
//   the account, when the browser asks not to be tracked, or PEOPLE_TTL_DAYS after it was made.
// - signups (optional): one row per person who signed up { keys, day, at, repeats? }, so a sign-up counts once per
//   person even when the account (and its people row) is deleted and made again (launch day 2026-12-09: 5 sign-up
//   events, 3 people). keys are keyed hashes of the account's stable identities (io.signupKeys: its email addresses
//   and its Google, GitHub or Microsoft ids, HMAC under the server's key), never an address or an account id. Kept
//   SIGNUP_TTL_DAYS while the account lives. When the account is deleted the row is marked goneAt and goes
//   SIGNUP_GONE_DAYS later (the privacy page's "deleted from the live service within 30 days"): long enough that a
//   delete-and-remake counts once, never kept for good. Dropped at once when the browser asks not to be tracked
//   (forget with { signup: true }).
// - the account's first touch (io.keepFirstTouch: users.firstTouch { source, campaign, day } and, since
//   growth/signup-attribution-1217, the browser's first visit's details: at, path, refHost, ref, utm, device, srsltid;
//   kept on the people row as touch), copied once
//   from its people row, so where a guest came from stays with the account when it signs up, and outlives
//   the people row. Removed with the people row (forget) and with the account. Never for an account from
//   before the funnel ('existing').
//
// Our own probe and test traffic (a report with probe: true, from ?probe=1, or a user agent with
// PROBE_UA_MARK) is still recorded, so a probe can check the path end to end, but marked: probe: true on
// its raw events, its people row and its first touch, and never in the days counts the Growth page reads.
//
// Counting never fails the request it rides on, and counts nothing:
// - where this is not Slatebox Cloud (on() false),
// - for a request whose headers say Do Not Track or Global Privacy Control,
// - for a crawler or a headless browser by its user agent (automatedFromHeaders, growth tick 42) that is not our own
//   probe: the browser leaves itself out (uncountedBrowser), and the server does too, so a crawler that runs the page
//   is never a visit or a guest,
// - for an account with no people row (one only the browser beacon makes, so an account whose
//   browser asked not to be tracked is never counted by the server either).
import { NEW_PEOPLE_STEPS, newPeopleKind } from '../../imports/api/common/new-people.mjs'
import { EVER_STEPS, OWN_STEPS, ownKind } from '../../imports/api/common/own-counts.mjs'
import {
  DEVICES, LINK_ACCOUNT_STEPS, LINK_STEPS, linkStepKind,
  ACTIVATION_STEPS, AGENT_STEPS, ARCH_STEPS, MAP_STEPS, MAP_VIEW_KINDS, COURSE_STEPS, COURSE_QUICK_STEPS, DRAW_STEPS, COURSE_STOP_STEPS, COURSE_STOP_MARKS, PROJECT_COURSE_KIND, courseStopReport, readCourseStop, readFirstChangeKind, MADE_KINDS, LIBRARY_STEPS, libraryStepKind, LIVE_STEPS, LIVE_ENTRY_STEPS, liveEntryKind, courseStepKind, readLiveStartKind, CONVERSION_OFFER, MOMENT_OFFERS, PAID_KINDS, PAY_PLANS, PAY_STEPS, PROMPT_CONVERT_DAYS, PROMPT_MOMENTS, PROMPT_STEPS, SIDE_STEPS, STARTER_STEPS, STEPS, DIRECT, EXISTING, OTHER,
  SAVE_CARD_STEPS, readSaveCardKind, cleanTouch, firstMadeOf, VIEWER_ANONYMOUS_STEPS, VIEWER_STEPS, viewerStepKind, JOINER_ANONYMOUS_STEPS, JOINER_STEPS, joinerStepKind, TEAMMATE_STEPS, TOGETHER_STEPS, TOGETHER_CARD_STEPS, AGENT_SLATE_STEPS, agentSlateKind, teammateReasonKind, togetherKind, automatedFromHeaders, cleanLabel, dayOf, payKind, paySurface, pageConverts, privacySignalFromHeaders, probeFromHeaders, promptKind, promptStep, readPromptKind, stepSource, weekOf,
} from '../../imports/api/common/growth.mjs'
import { FOUND_US_AGENTS, FOUND_US_CHOICES, FOUND_US_STEPS, foundUsStepKind } from '../../imports/api/common/found-us.mjs'
import { VIEWER_SIGNUP_DAYS } from '../../imports/api/common/viewer-copy.mjs'
import { JOINER_SIGNUP_DAYS } from '../../imports/api/common/joiner-keep.mjs'

/**
 * Once a day per key, in this process: fresh(key) is true the first time a key is asked on a day, false after. Holds at
 * most `max` keys (the oldest go first). For the meter's refusals, which an agent may repeat in a loop (growth/meteor.js).
 */
export function createDailyOnce({ now = Date.now, max = 20000 } = {}) {
  const seen = new Map()
  return {
    fresh(key) {
      const day = dayOf(now())
      if (seen.get(key) === day) return false
      seen.delete(key)
      seen.set(key, day)
      if (seen.size > max) seen.delete(seen.keys().next().value)
      return true
    },
  }
}

export const RAW_TTL_DAYS = 90
export const AGGREGATE_TTL_DAYS = 800
// a people row goes this long after it was made (a guest that never came back, an account long counted)
export const PEOPLE_TTL_DAYS = 400
// a sign-up's identity row (signups) goes this long after the sign-up, like the counts it keeps honest
export const SIGNUP_TTL_DAYS = 800
// after its account is deleted, a sign-up's identity row goes this long later (goneAt), unless the person is back sooner
export const SIGNUP_GONE_DAYS = 30
// the signups row that says the backfill from the people rows ran (backfillSignups): one server does it, once
export const SIGNUP_BACKFILL_MARK = 'backfill:people-v1'
// an account older than this is never new to the funnel, whatever the browser remembers
export const NEW_ACCOUNT_DAYS = 365
export const SUMMARY_WEEKS = 12
// the source of an account an agent's connection made (agentDoor): launch-watch counts it in its agent bucket
export const AGENT_DOOR = 'agent'
export const TOP_SOURCES = 15
export const TOP_CAMPAIGNS = 10
// an account made this long before the browser's first remembered visit was here before the funnel
export const EXISTING_AFTER_MS = 2 * 86_400_000
// an account's state (slates, shares, payments) is read at most this often per server process
export const RECHECK_MS = 10 * 60_000
// the course catch-up (catchUpCourses) reads only for a people row made this recently: the steps it recovers are the
// ones a learner reached in the moments before the row existed. A row made earlier has had its steps counted live
// since, so its older courses are never counted at once (a deploy would stamp months of stops with that week's date)
export const COURSE_CATCH_UP_MS = 60 * 60_000
// at most this many different source and campaign labels a day per server process come from browsers;
// past it a new label counts as 'other', so made-up labels cannot fill the database with rows
export const LABELS_PER_DAY = 300
const DAY = 86_400_000
// what an account's state read (io.state) can say it has done: the funnel's slate, share and invite, and the side step
// activated (a slate of its own with ACTIVATED_NOTES or more notes, changed after it was made)
const STATE_STEPS = Object.freeze(['slate', 'share', 'invite', ...ACTIVATION_STEPS])
const NO_CAMPAIGN = '-'
const NO_KIND = '-'

const emptySteps = () => Object.fromEntries(STEPS.map((step) => [step, 0]))
const emptyAgent = () => Object.fromEntries(AGENT_STEPS.map((step) => [step, 0]))
const emptyStarter = () => Object.fromEntries(STARTER_STEPS.map((step) => [step, 0]))
const emptyFoundUs = () => Object.fromEntries(FOUND_US_CHOICES.map((choice) => [choice, 0]))
const emptyFoundUsAgents = () => Object.fromEntries(FOUND_US_AGENTS.map((agent) => [agent, 0]))
const emptyPaid = () => Object.fromEntries(PAID_KINDS.map((kind) => [kind, 0]))
const emptyPrompt = () => ({ shown: 0, clicked: 0, converted: 0, agentShown: 0, agentClicked: 0 })
const byOffer = (moment) => Object.fromEntries(MOMENT_OFFERS[moment].map((offer) => [offer, 0]))
const emptyPrompts = () => Object.fromEntries(PROMPT_MOMENTS.map((moment) => [moment, {
  shown: 0, clicked: byOffer(moment), converted: byOffer(moment), agentShown: 0, agentClicked: byOffer(moment),
}]))
// a summary row's prompt step → [the moment's field, whether it is counted by offer]
const PROMPT_FIELDS = Object.freeze({
  'prompt-shown': ['shown', false], 'prompt-clicked': ['clicked', true], 'prompt-converted': ['converted', true],
  'prompt-agent-shown': ['agentShown', false], 'prompt-agent-clicked': ['agentClicked', true],
})
// where a prompt's once-per-account mark lives on the people row: steps.<step>:<kind>, a dot-free field name
export const promptMark = (step, kind) => `${step}:${String(kind).replace(/\./g, '~')}`
// where a course step's once-per-account-per-course mark lives on the people row: steps.<step>:<itemId> (an id has no dot)
export const courseMark = (step, kind) => `${step}:${kind}`
// the day a moment was last shown (by either door), for the conversion window: promptLast.<moment>
export const promptLastField = (moment) => `promptLast.${moment}`
// where a pay step's once-a-day mark lives on the people row: payDay.<step>:<kind>, a dot-free field name
export const payMark = (step, kind) => `payDay.${step}:${String(kind).replace(/\./g, '~')}`
// the surface the account last opened the sheet from, per plan, so the server's own steps (a session made, paid,
// ran out) are counted under it: paySurface.<plan>
export const paySurfaceField = (plan) => `paySurface.${plan}`
// the steps the page reports; the rest the server sees itself (the checkout method, the processor's webhook)
const PAGE_PAY_STEPS = new Set(['pay-sheet-shown', 'pay-sheet-closed'])

/** What a browser's visit report may carry, cleaned; anything else is dropped. */
export function readVisit(input) {
  const value = input && typeof input === 'object' ? input : {}
  const since = typeof value.since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.since) ? value.since : null
  const tagged = value.tagged === true
  return {
    source: cleanLabel(value.source) || DIRECT,
    campaign: cleanLabel(value.campaign ?? '') || null,
    first: value.first === true,
    since,
    tagged,
    tagSource: tagged ? cleanLabel(value.tagSource) || 'other' : null,
    tagCampaign: tagged ? cleanLabel(value.tagCampaign ?? '') || null : null,
    ...(value.probe === true && { probe: true }),
    // the page had a person's first trusted input (GrowthBeacon): the side step 'first-input' (HUMAN_STEPS)
    ...(value.human === true && { human: true }),
    // the device this browser is, for an account whose browser was here before its details were kept
    ...(DEVICES.includes(value.device) && { device: value.device }),
    // the browser's first visit's details (growth.mjs cleanTouch: landing path, referring host, ref and utm, device)
    ...(cleanTouch(value.touch) && { touch: cleanTouch(value.touch) }),
  }
}

/** The first-touch fields an account keeps: { source, campaign, day } and, when the browser kept them, the details. */
export function firstTouchOf(person, day) {
  const details = cleanTouch(person.touch)
  return {
    source: person.source,
    campaign: person.campaign ?? null,
    day,
    ...(details && { ...details, ...(details.at && { at: new Date(details.at) }) }),
    ...(!details?.device && person.device && { device: person.device }),
    ...(person.probe === true && { probe: true }),
  }
}

/**
 * The recorder.
 * stores: { events, days, people } (raw Mongo collections)
 * io: { account(userId) -> { createdAt, isAnonymous } | null, state(userId) -> { slate, share, invite, activated, paid: { kind: bool } },
 *       keepFirstTouch(userId, { source, campaign, day, probe? }) (optional), forgetFirstTouch(userId) (optional),
 *       signupKeys(userId) -> [hashed identity] (optional: without it, or with none, a sign-up counts once per account),
 *       keepFirstMade(userId, { kind, template?, at, probe? }) (optional), firstSlate(userId) -> the account's oldest slate,
 *       only the fields firstMadeOf reads (optional),
 *       courseReached(userId) -> [{ itemId, stops }] (optional: the library courses the account has started and how many
 *       different stops of each it has reached; see catchUpCourses) }
 * signups: the raw collection of sign-up identity rows (optional, see the top of this file).
 * on(): whether this server is Slatebox Cloud.
 */
/** A counted step's kind, as kept: see reach (a known name, a clean label, or none). */
const baseSideLabel = (step, kind) => (LIVE_STEPS.includes(step) ? readLiveStartKind(kind) : (STARTER_STEPS.includes(step) || ARCH_STEPS.includes(step)) && kind ? cleanLabel(kind) : stepSource(step, kind))
// "Bring a teammate" shown: why (kept | notes), a known reason only (growth tick 53)
// (and the first change on a slate: where from, pressed or on its own, how long; a known kind only, growth tick 61)
const SIDE_KINDS = { 'first-change': readFirstChangeKind, made: (kind) => (MADE_KINDS.includes(kind) ? kind : null), ...Object.fromEntries(TEAMMATE_STEPS.map((step) => [step, teammateReasonKind])) }
const sideLabel = (step, kind) => (SIDE_KINDS[step] ? SIDE_KINDS[step](kind) : baseSideLabel(step, kind))

export function createGrowthFunnel({ events, days, people, signups = null, io, on = () => false, now = () => Date.now(), log = console, recheckMs = RECHECK_MS, remembered = 5000, labelsPerDay = LABELS_PER_DAY }) {
  // when each account's state was last read, so a busy account costs a few reads a while, not a read per report
  const checked = new Map()
  // the source and campaign labels browsers brought today (LABELS_PER_DAY)
  let labels = { day: null, seen: new Set() }
  function admit(source, campaign) {
    const day = dayOf(now())
    if (labels.day !== day) labels = { day, seen: new Set() }
    const key = `${source}|${campaign || NO_CAMPAIGN}`
    if (labels.seen.has(key)) return { source, campaign }
    if (labels.seen.size >= labelsPerDay) return { source: OTHER, campaign: null }
    labels.seen.add(key)
    return { source, campaign }
  }
  async function bump({ step, kind = null, source, campaign = null, probe = false }) {
    const at = now()
    const day = dayOf(at)
    const week = weekOf(day)
    await events.insertOne({ step, kind, source, campaign, day, week, at: new Date(at), ...(probe && { probe: true }) })
    // our own probes: raw events only (marked), never in the counts
    if (probe) return
    await days.updateOne(
      { _id: [day, source, campaign || NO_CAMPAIGN, step, kind || NO_KIND].join('|') },
      { $inc: { n: 1 }, $setOnInsert: { day, week, source, campaign, step, kind, at: new Date(Date.parse(`${day}T00:00:00Z`)) } },
      { upsert: true },
    )
  }

  /**
   * Whether this account's sign-up is its person's first: none of its identity keys (io.signupKeys) is on a signups row.
   * The first one makes the row; a repeat (an account deleted and made again with the same address or Google id) adds
   * any new key to the person's row and is not counted. Without the store, the keys or on an error: counted (once per
   * account, as before), so a sign-up is never lost to this check.
   */
  async function firstSignup(person, fresh) {
    if (!signups || !io.signupKeys) return true
    try {
      const keys = [...new Set((await io.signupKeys(person._id)) || [])].filter((k) => typeof k === 'string' && k)
      if (!keys.length) return true
      const before = await signups.findOne({ keys: { $in: keys } }, { projection: { _id: 1 } })
      if (before) {
        // back with a new account: the row lives with it again (goneAt cleared)
        await signups.updateOne({ _id: before._id }, { $addToSet: { keys: { $each: keys } }, $inc: { repeats: 1 }, $unset: { goneAt: '' } }).catch(() => {})
        return false
      }
      const at = now()
      try {
        await signups.insertOne({ keys, day: dayOf(at), at: new Date(at), ...(person.probe === true && { probe: true }) })
      } catch (error) {
        // another server made the person's row a moment ago (the unique index on keys): a repeat
        if (error?.code === 11000) return false
        throw error
      }
      if (fresh && !person.probe && io.welcome) {
        await io.welcome(person._id, keys[0], at).catch(() => log.warn?.('growth: welcome queue unavailable'))
      }
      return true
    } catch (error) {
      log.warn?.(`growth: sign-up identity not checked (${error?.message})`)
      return true
    }
  }

  /** One new account or guest, by its device, under its source (new-people.mjs). An account from before the funnel is not new. */
  async function bumpNew(step, person) {
    if (!NEW_PEOPLE_STEPS.includes(step) || person.source === EXISTING || person.probe === true) return
    if (io.isNewPerson && !(await io.isNewPerson(person._id))) return
    await bump({ step, kind: newPeopleKind(person.touch?.device || person.device), source: person.source, campaign: person.campaign })
  }

  /** The account's row remembers that a step of own-counts.mjs EVER_STEPS happened to it (and for a refusal or a broken page, which sort): never when, never how often. */
  async function ever({ userId, step: name, kind = null }) {
    const label = EVER_STEPS.includes(name) ? ownKind(name, kind) : null
    if (!on() || !label || typeof userId !== 'string' || !userId) return false
    return ((await people.updateOne({ _id: userId }, { $set: { [`ever.${name}.${label}`]: true } }))?.matchedCount ?? 0) === 1
  }

  /** Marks a step for an account once; true when this call was the first. */
  async function markOnce(person, key) {
    const day = dayOf(now())
    const result = await people.updateOne({ _id: person._id, [`steps.${key}`]: { $exists: false } }, { $set: { [`steps.${key}`]: day } })
    return (result?.modifiedCount ?? 0) === 1
  }

  /**
   * A paid prompt's step (PROMPT_STEPS), once per account per kind: shown with the moment as its kind, clicked and
   * converted with '<moment>.<offer>'.
   */
  async function reachPrompt(person, step, kind) {
    const parsed = readPromptKind(kind)
    if (!parsed || step.endsWith('-shown') !== (parsed.offer === null)) return false
    if (!(await markOnce(person, promptMark(step, kind)))) return false
    await bump({ step, kind, source: person.source, campaign: person.campaign, probe: person.probe === true })
    return true
  }

  /** The moment was shown (or chosen) today: the conversion window runs from its latest day, not its first. */
  async function seen(person, moment) {
    await people.updateOne({ _id: person._id }, { $max: { [promptLastField(moment)]: dayOf(now()) } })
  }

  /**
   * The account signed up, paid or added its own key (offer): each paid prompt it was shown in the last
   * PROMPT_CONVERT_DAYS that offers it converted, once per moment and offer. Asked at every payment (a second top-up,
   * a top-up by someone who had topped up before the prompt), not only the first of its kind.
   */
  async function convert(person, offer) {
    if (!offer) return
    const fresh = await people.findOne({ _id: person._id })
    const marked = fresh?.steps || {}
    const oldest = dayOf(now() - PROMPT_CONVERT_DAYS * DAY)
    for (const moment of PROMPT_MOMENTS) {
      if (!MOMENT_OFFERS[moment].includes(offer)) continue
      // the latest day it was shown; a row from before promptLast was kept reads its first marks
      const last = fresh?.promptLast?.[moment]
        ?? [marked[promptMark('prompt-shown', moment)], marked[promptMark('prompt-agent-shown', moment)]].filter((d) => typeof d === 'string').sort().at(-1)
      if (typeof last !== 'string' || last < oldest) continue
      await reachPrompt(person, 'prompt-converted', promptKind(moment, offer))
    }
  }

  async function reach(person, step, kind = null, fresh = false) {
    if (!STEPS.includes(step) && !SIDE_STEPS.includes(step)) return false
    if (step === 'paid' && !PAID_KINDS.includes(kind)) return false
    // the paid prompts count for every account, one from before the funnel too (a team on Cloud since before it)
    if (PROMPT_STEPS.includes(step)) return reachPrompt(person, step, kind)
    // a slate two people were on live at once (together-core.mjs records each slate once): every slate counts, so no
    // once-per-account mark, and an account from before the funnel too (its slates still get their second person)
    if (TOGETHER_STEPS.includes(step)) {
      const label = togetherKind(kind)
      if (!label) return false
      await bump({ step, kind: label, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    // the worked-together card and what came of it (from-slate-core.mjs keeps each once per slate): every slate counts,
    // like together, an account from before the funnel too; no kind
    if (TOGETHER_CARD_STEPS.includes(step)) {
      await bump({ step, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    // sharing a slate an outside agent made (the offer, the link, a teammate in): kept once per slate where it happens,
    // so every slate counts, an account from before the funnel too; a known kind only
    if (AGENT_SLATE_STEPS.includes(step)) {
      const label = agentSlateKind(step, kind)
      if (!label) return false
      await bump({ step, kind: label, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    // a file made, a link shared or turned off, by the person or their agent: every one counts, an account from before the
    // funnel too; a known kind only
    if (LINK_ACCOUNT_STEPS.includes(step)) {
      const label = linkStepKind(step, kind)
      if (!label) return false
      await bump({ step, kind: label, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    if (LINK_STEPS.includes(step)) return false
    // an account from before the funnel counts only what it pays
    if (person.source === EXISTING && step !== 'paid') return false
    let counted = false
    if (step === 'paid') {
      if (await markOnce(person, `paid_${kind}`)) {
        await bump({ step, kind, source: person.source, campaign: person.campaign, probe: person.probe === true })
        counted = true
      }
      // every payment may convert a prompt shown since (once per moment and offer), the first of its kind or not
      await convert(person, CONVERSION_OFFER[`paid:${kind}`])
      if (await markOnce(person, 'paid')) {
        await bump({ step, source: person.source, campaign: person.campaign, probe: person.probe === true })
        counted = true
      }
      return counted
    }
    // a course step (and the quick run's finale): once per account per course (courseMark), its kind the course's library
    // item id; none, not counted
    if (COURSE_STEPS.includes(step) || COURSE_QUICK_STEPS.includes(step)) {
      const course = courseStepKind(kind)
      if (!course || !(await markOnce(person, courseMark(step, course)))) return false
      await bump({ step, kind: course, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    // a course stop reached (the n-th different stop of a course): once per account per course and mark, its kind the
    // mark alone ('stop-3'), never the course
    if (COURSE_STOP_STEPS.includes(step)) {
      const stop = readCourseStop(kind)
      if (!stop || !(await markOnce(person, courseMark(step, stop.mark)))) return false
      await bump({ step, kind: stop.kind, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    // a library item opened or copied (growth tick 56): once per account per step and kind ('<screen>-<item kind>')
    if (LIBRARY_STEPS.includes(step)) {
      const label = libraryStepKind(kind)
      if (!label || !(await markOnce(person, courseMark(step, label)))) return false
      await bump({ step, kind: label, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    // the viewer card on someone else's slate (viewer-copy.mjs): once per account per step and kind, a known kind only
    if (VIEWER_STEPS.includes(step)) {
      const label = viewerStepKind(step, kind)
      if (!label) return false
      // a sign-up is a new account's (one from before the funnel, EXISTING, never reaches here): never one whose own
      // sign-up was counted longer ago than the card's window (an old account signed in again after pressing Start)
      if (step === 'viewer-signup') {
        const signedUp = person.steps?.signup
        if (typeof signedUp === 'string' && Date.parse(`${signedUp}T00:00:00Z`) < Date.parse(`${dayOf(now())}T00:00:00Z`) - VIEWER_SIGNUP_DAYS * DAY) return false
      }
      if (!(await markOnce(person, courseMark(step, label)))) return false
      await bump({ step, kind: label, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    // the joiner card on someone else's slate (joiner-keep.mjs): once per account per step and kind, a known kind only;
    // a sign-up only for an account whose own sign-up is within the card's window
    if (JOINER_STEPS.includes(step)) {
      const label = joinerStepKind(step, kind)
      if (!label) return false
      if (step === 'joiner-signup') {
        const signedUp = person.steps?.signup
        if (typeof signedUp === 'string' && Date.parse(`${signedUp}T00:00:00Z`) < Date.parse(`${dayOf(now())}T00:00:00Z`) - JOINER_SIGNUP_DAYS * DAY) return false
      }
      if (!(await markOnce(person, courseMark(step, label)))) return false
      await bump({ step, kind: label, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    // the guest save card's context and outcome (save-v2): once per account per step and kind, a known kind only
    if (SAVE_CARD_STEPS.includes(step)) {
      const label = readSaveCardKind(step, kind)
      if (!label || !(await markOnce(person, courseMark(step, label)))) return false
      await bump({ step, kind: label, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    // a way in to Slatebox Live seen or opened: once per account per entry, its kind the entry; an unknown one, not counted
    if (LIVE_ENTRY_STEPS.includes(step)) {
      const entry = liveEntryKind(kind)
      if (!entry || !(await markOnce(person, courseMark(step, entry)))) return false
      await bump({ step, kind: entry, source: person.source, campaign: person.campaign, probe: person.probe === true })
      return true
    }
    if (await markOnce(person, step)) {
      // a sign-up counts once per person, not per account (firstSignup): a repeat is marked on the row, never counted
      if (step === 'signup' && !(await firstSignup(person, fresh))) return false
      if (step === 'signup') await bumpNew('new-account', person)
      // an agent starter says which (the slate's origin, the starter's id): a clean label, else none
      // (and an architecture step, which repository: its campaign label)
      // (and a share or an invitation, the control it came from: stepSource, a known name only)
      // (and a call listened to, where it was started and on which plan: readLiveStartKind, known names only)
      // (and how they heard about Slatebox: the choice, or which agent, known names only; found-us.mjs)
      const label = FOUND_US_STEPS.includes(step) ? foundUsStepKind(step, kind) : sideLabel(step, kind)
      await bump({ step, kind: label, source: person.source, campaign: person.campaign, probe: person.probe === true })
      if (CONVERSION_OFFER[step]) await convert(person, CONVERSION_OFFER[step])
      counted = true
    }
    return counted
  }

  /**
   * The account keeps where it first came from (users.firstTouch), copied from its people row: set once,
   * so a later link never moves it, and a row from before this existed gets it at its next report.
   */
  async function keepFirstTouch(userId, person) {
    if (!io.keepFirstTouch || person.source === EXISTING) return
    const day = typeof person.firstDay === 'string' ? person.firstDay : dayOf(now())
    await io.keepFirstTouch(userId, firstTouchOf(person, day))
  }

  async function personFor(userId, visit) {
    const account = await io.account(userId)
    if (!account) return null
    // a student account (Slatebox Classes) is never counted: no people row, so none of its steps is either
    if (account.classroom?.student === true) return null
    const created = account.createdAt instanceof Date ? account.createdAt.getTime() : Number(account.createdAt) || 0
    const since = Date.parse(`${visit.since || dayOf(now())}T00:00:00Z`)
    const existing = created > 0 && (created < since - EXISTING_AFTER_MS || created < now() - NEW_ACCOUNT_DAYS * DAY)
    const today = dayOf(now())
    let fresh = false
    try {
      const made = await people.updateOne(
        { _id: userId },
        { $setOnInsert: { source: existing ? EXISTING : visit.source, campaign: existing ? null : visit.campaign, firstDay: today, at: new Date(now()), steps: {}, ...(visit.probe && { probe: true }), ...(!existing && visit.touch && { touch: visit.touch }) } },
        { upsert: true },
      )
      fresh = (made?.upsertedCount ?? 0) === 1
    } catch (error) {
      // a duplicate key from a race is the row already there
      if (error?.code !== 11000) throw error
    }
    // a browser marked as a probe after its account was first counted: the row says so from now on
    if (visit.probe) await people.updateOne({ _id: userId, probe: { $exists: false } }, { $set: { probe: true } })
    // a new account's or guest's device, when its row came without (made for an agent, or a browser from before it was kept)
    const device = visit.touch?.device || visit.device
    if (device && !existing && created > now() - EXISTING_AFTER_MS) await people.updateOne({ _id: userId, device: { $exists: false }, 'touch.device': { $exists: false } }, { $set: { device } })
    const person = await people.findOne({ _id: userId })
    if (person && fresh && account.isAnonymous === true) await bumpNew('new-guest', person)
    if (person) await keepFirstTouch(userId, person)
    return person ? { person, account } : null
  }


  /** Catches up on every step this account has reached (the visit report, and after a known change). */
  async function reconcile(person, account) {
    const counted = []
    // A delayed first visit or OAuth connection from an old account must not trigger a welcome.
    const created = +new Date(account?.createdAt)
    const fresh = created > now() - 15 * 60000 && created <= now()
    if (account && account.isAnonymous === false && (await reach(person, 'signup', null, fresh))) counted.push('signup')
    if (person.firstDay && person.firstDay !== dayOf(now()) && (await reach(person, 'return'))) counted.push('return')
    const marked = person.steps || {}
    const open = person.source === EXISTING
      ? PAID_KINDS.some((kind) => !marked[`paid_${kind}`])
      : [...STATE_STEPS].some((step) => !marked[step]) || PAID_KINDS.some((kind) => !marked[`paid_${kind}`])
    const last = checked.get(person._id)
    if (!open || (last !== undefined && now() - last < recheckMs)) return counted
    checked.delete(person._id)
    checked.set(person._id, now())
    if (checked.size > remembered) checked.delete(checked.keys().next().value)
    const state = (await io.state(person._id)) || {}
    for (const step of STATE_STEPS) if (state[step] && (await reach(person, step))) counted.push(step)
    for (const kind of PAID_KINDS) if (state.paid?.[kind] && (await reach(person, 'paid', kind))) counted.push(`paid:${kind}`)
    // a first slate made before the account's row existed (or before first-made was kept): read from the slate itself
    if (state.slate && !person.made && person.source !== EXISTING && io.firstSlate) {
      const row = await io.firstSlate(person._id)
      if (row) await keepMade({ userId: person._id, row })
    }
    return counted
  }

  /**
   * The course steps an account reached before its people row existed (2026-12-13). A guest is made when a visitor
   * presses Start, and the learner's first stops are opened at once; the page's report that makes the people row comes
   * a moment later, and a step for an account with no row is not counted. On PROD a learner who opened 8 stops was
   * counted from stop 7, and most learners had no course-start or course-stop at all, so the funnel could not show the
   * step from stop 1 to stop 2. Read when a report comes in (at most once per recheckMs per account): each course the
   * account started (course-start) and each stop mark it reached (course-stop), every one still kept once per account.
   * Only while the row is new (COURSE_CATCH_UP_MS): an older row's courses were counted live, and catching up on them
   * would date old stops at the catch-up (the first visit after a deploy) and inflate that week's course counts.
   */
  const caught = new Map()
  async function catchUpCourses(person) {
    if (typeof io.courseReached !== 'function' || person.source === EXISTING) return []
    const rowAt = person.at instanceof Date ? person.at.getTime() : Number(person.at) || 0
    if (!rowAt || now() - rowAt > COURSE_CATCH_UP_MS) return []
    const last = caught.get(person._id)
    if (last !== undefined && now() - last < recheckMs) return []
    caught.delete(person._id)
    caught.set(person._id, now())
    if (caught.size > remembered) caught.delete(caught.keys().next().value)
    let list
    try {
      list = await io.courseReached(person._id)
    } catch (error) {
      log.warn?.(`growth: course catch-up not read (${error?.message})`)
      return []
    }
    const marked = person.steps || {}
    const counted = []
    for (const entry of Array.isArray(list) ? list.slice(0, 50) : []) {
      const course = courseStepKind(entry?.itemId)
      if (!course || course === PROJECT_COURSE_KIND) continue
      if (!marked[courseMark('course-start', course)] && (await reach(person, 'course-start', course))) counted.push('course-start')
      const stops = Math.floor(Number(entry.stops) || 0)
      for (const n of COURSE_STOP_MARKS) {
        if (n > stops) break
        const report = courseStopReport(course, n)
        const stop = report && readCourseStop(report)
        if (!stop || marked[courseMark('course-stop', stop.mark)]) continue
        if (await reach(person, 'course-stop', report)) counted.push('course-stop')
      }
    }
    return counted
  }

  const safely = (fn, fallback) => async (...args) => {
    try {
      return await fn(...args)
    } catch (error) {
      log.warn?.(`growth: not recorded (${error?.message})`)
      return fallback
    }
  }

  /**
   * A browser's report of one page load (or of a sign-in during it): { userId|null, input, headers }.
   * → { counted: [steps] }
   */
  async function visit({ userId = null, input, headers = {} }) {
    if (!on() || privacySignalFromHeaders(headers)) return { counted: [] }
    // a student account (Slatebox Classes) is left out of every count, the landing included
    if (userId && (await io.account(userId))?.classroom?.student === true) return { counted: [] }
    const report = readVisit(input)
    if (probeFromHeaders(headers)) report.probe = true
    const probe = report.probe === true
    // a crawler or headless browser counts nothing, unless it is our own probe (?probe=1 in a headless browser): kept apart
    if (!probe && automatedFromHeaders(headers)) return { counted: [] }
    ;({ source: report.source, campaign: report.campaign } = admit(report.source, report.campaign))
    if (report.tagged) ({ source: report.tagSource, campaign: report.tagCampaign } = admit(report.tagSource, report.tagCampaign))
    const counted = []
    if (report.tagged) {
      await bump({ step: 'landing', source: report.tagSource, campaign: report.tagCampaign, probe })
      counted.push('landing')
    }
    if (!userId) {
      if (report.first) {
        await bump({ step: 'visit', source: report.source, campaign: report.campaign, probe })
        counted.push('visit')
      }
      return { counted }
    }
    const found = await personFor(userId, report)
    if (!found) return { counted }
    const { person, account } = found
    if (report.first && (await reach(person, 'visit'))) counted.push('visit')
    if (report.human && (await reach(person, 'first-input'))) counted.push('first-input')
    counted.push(...(await reconcile(person, account)))
    counted.push(...(await catchUpCourses(person)))
    return { counted }
  }

  /** A known change on the server (a slate made, a link shared, an invitation sent). */
  async function step({ userId, step: name, kind = null }) {
    if (!on() || typeof userId !== 'string' || !userId) return false
    const person = await people.findOne({ _id: userId })
    if (!person) return false
    // Explicit signup also covers a long-lived guest converting to a member.
    return reach(person, name, kind, name === 'signup')
  }

  /**
   * A paid prompt shown or clicked: { userId, moment, stage, offer, via }. via 'app' (the page: its notice, its chat
   * buttons) or 'agent' (a refusal an agent got over the API, exec or MCP; a click on one of its links the person opened).
   * A click says the prompt was shown too, by the same door. Converted is counted by the server from the signup and
   * paid steps (convert), except a one-click save from the guest save nudge's card (pageConverts: Google or a passkey),
   * which the page reports once the account is a member: Google's account is often another than the guest's, so no
   * signup step could tie it to the nudge. → whether anything new was counted.
   */
  async function prompt({ userId, moment, stage, offer = null, via = 'app' }) {
    if (!on() || typeof userId !== 'string' || !userId) return false
    if (via !== 'app' && via !== 'agent') return false
    if (stage === 'converted') {
      if (via !== 'app' || !pageConverts(moment, offer)) return false
      const member = await people.findOne({ _id: userId })
      return member ? reachPrompt(member, 'prompt-converted', promptKind(moment, offer)) : false
    }
    if (stage !== 'shown' && stage !== 'clicked') return false
    if (!promptKind(moment) || (stage === 'clicked' && !promptKind(moment, offer))) return false
    const person = await people.findOne({ _id: userId })
    if (!person) return false
    await seen(person, moment)
    const shown = await reachPrompt(person, promptStep('shown', via), moment)
    if (stage === 'shown') return shown
    return (await reachPrompt(person, promptStep('clicked', via), promptKind(moment, offer))) || shown
  }

  /**
   * An architecture step (ARCH_STEPS), or a library step (LIBRARY_STEPS), or a diagram link's (DRAW_STEPS, no kind), or a repository map's (MAP_STEPS), or a shared link's (LINK_STEPS), by a visitor with no account: counted by the
   * day under the source and campaign their browser remembers (sb-growth), never per person (there is none). kind: which
   * repository (a clean label), or for a library step '<screen>-<item kind>' (libraryStepKind).
   * → whether it was counted.
   */
  async function anonymousStep({ step: name, kind = null, source = null, campaign = null, probe = false, headers = {} }) {
    const viewer = VIEWER_ANONYMOUS_STEPS.includes(name)
    const joiner = JOINER_ANONYMOUS_STEPS.includes(name)
    const map = MAP_STEPS.includes(name)
    // a shared link opened, or one of its files fetched: a visitor's; the other link steps are an account's
    const link = LINK_STEPS.includes(name) && !LINK_ACCOUNT_STEPS.includes(name)
    // what every server counts for itself (own-counting.mjs): an account's, counted here all the same, as a total that names nobody
    const own = OWN_STEPS.includes(name)
    if (!on() || !(link || ARCH_STEPS.includes(name) || map || DRAW_STEPS.includes(name) || LIBRARY_STEPS.includes(name) || viewer || joiner || own) || privacySignalFromHeaders(headers)) return false
    // a library step's kind is a known '<screen>-<item kind>' only (growth tick 56); none, not counted
    // (and a viewer card's, its surface, or '<surface>-<offer>' for a click: viewerStepKind)
    // (and a joiner card's, its moment, or '<moment>-<offer>' for a click: joinerStepKind)
    const known = LIBRARY_STEPS.includes(name) || viewer || joiner || link || own
    const label = LIBRARY_STEPS.includes(name) ? libraryStepKind(kind) : own ? ownKind(name, kind) : link ? linkStepKind(name, kind) : viewer ? viewerStepKind(name, kind) : joiner ? joinerStepKind(name, kind) : DRAW_STEPS.includes(name) ? null : map ? (MAP_VIEW_KINDS.includes(kind) ? kind : null) : cleanLabel(kind ?? '') || null
    if (known && !label) return false
    const marked = probe === true || probeFromHeaders(headers)
    // and a crawler or headless browser that runs the library's pages (or a shared slate, a Living architecture one
    // included) counts nothing there, unless it is our own probe (fix/growth-events-verify-1214: arch steps were let through)
    // (a README badge is fetched by a program, GitHub's picture proxy: that fetch is the step)
    if (!marked && name !== 'map-badge' && automatedFromHeaders(headers)) return false
    const admitted = admit(cleanLabel(source) || DIRECT, cleanLabel(campaign ?? '') || null)
    await bump({ step: name, kind: label, source: admitted.source, campaign: admitted.campaign, probe: marked })
    return true
  }

  /**
   * A pay sheet step (PAY_STEPS): { userId, step, plan, surface?, stage? }. Once per account per day per step and kind.
   * The page says where the sheet was opened (shown, closed); a step the server sees (checkout-started, -completed,
   * -expired) is counted under the surface the account last opened that plan's sheet from. Every account with a people
   * row counts, one from before the funnel too (like the paid prompts). probe: the step itself is our own probe's (a
   * session whose metadata says probe '1', a request with the probe user agent), marked even when the account's row is
   * not. → whether it was counted.
   */
  async function payStep({ userId, step: name, plan, surface = null, stage = null, probe = false }) {
    if (!on() || typeof userId !== 'string' || !userId) return false
    if (!PAY_STEPS.includes(name) || !PAY_PLANS.includes(plan)) return false
    const person = await people.findOne({ _id: userId })
    if (!person) return false
    const where = PAGE_PAY_STEPS.has(name) ? paySurface(surface) : paySurface(person.paySurface?.[plan])
    if (name === 'pay-sheet-shown') await people.updateOne({ _id: userId }, { $set: { [paySurfaceField(plan)]: where } })
    const kind = payKind(name, { plan, surface: where, stage })
    if (!kind) return false
    const day = dayOf(now())
    const field = payMark(name, kind)
    const result = await people.updateOne({ _id: userId, [field]: { $ne: day } }, { $set: { [field]: day } })
    if ((result?.modifiedCount ?? 0) !== 1) return false
    await bump({ step: name, kind, source: person.source, campaign: person.campaign, probe: person.probe === true || probe === true })
    return true
  }

  /** After a payment or a new key: read this account's state again at its next report. */
  function recheck(userId) {
    checked.delete(userId)
  }

  /**
   * An agent connected to an account (the MCP OAuth consent, agent-slates-opened 2026-12-13): { userId, client }. A people
   * row is made only by a browser's visit report, and the consent page sends none, so an account made there to connect an
   * agent (Le Chat and Cursor that week) had no row and every server step it reached (signup, slate, activated) was
   * dropped. Its row is made here, source AGENT_DOOR and the client's name as the campaign, unless the account already has
   * one (a visit came first: that source stands); then it catches up like a visit. An account from before the funnel is
   * EXISTING, as a visit would make it. → { counted: [steps] }
   */
  async function agentDoor({ userId, client = null }) {
    if (!on() || typeof userId !== 'string' || !userId) return { counted: [] }
    const found = await personFor(userId, { source: AGENT_DOOR, campaign: cleanLabel(client ?? '') || null, since: null })
    if (!found) return { counted: [] }
    checked.delete(userId)
    return { counted: await reconcile(found.person, found.account) }
  }

  /** A change the server saw that the account's state read may now show (an agent made it a slate): catch up, if it has a row. */
  async function catchUp(userId) {
    if (!on() || typeof userId !== 'string' || !userId) return []
    const person = await people.findOne({ _id: userId })
    if (!person) return []
    checked.delete(userId)
    return reconcile(person, await io.account(userId))
  }

  /**
   * Forget an account: its people row and its first touch (the browser asked, or the account went). Raw events never hold
   * its id. { signup: true } (the browser asked not to be tracked): its sign-up identity row too, at once. When the
   * account goes (no flag; called before the account is removed, so its identities can still be read): the row is
   * marked goneAt and deleted SIGNUP_GONE_DAYS later, so a remake within that time counts once, and nothing outlives it.
   */
  async function forget(userId, { signup = false } = {}) {
    if (typeof userId !== 'string' || !userId) return false
    if (signups && io.signupKeys) {
      const keys = (await io.signupKeys(userId)) || []
      if (keys.length && signup) await signups.deleteMany({ keys: { $in: keys } })
      else if (keys.length) await signups.updateMany({ keys: { $in: keys } }, { $set: { goneAt: new Date(now()) } })
    }
    await people.deleteOne({ _id: userId })
    if (io.forgetFirstTouch) await io.forgetFirstTouch(userId)
    // the guests that became this account (handOver): their rows hold the same person's first touch and first thing
    // made, and name the account, so they go too (a bounded loop: an account has few guests)
    for (let left = 50; left > 0; left -= 1) {
      const guest = await people.findOne({ handedOverTo: userId })
      if (!guest) break
      await people.deleteOne({ _id: guest._id })
      if (io.forgetFirstTouch) await io.forgetFirstTouch(guest._id)
    }
    return true
  }

  /**
   * Once per database (the SIGNUP_BACKFILL_MARK row, so one server of many does it): a signups row for every account
   * already counted as signed up (its people row's steps.signup day), so an account from before this check that is
   * deleted and made again is not counted a second time. → how many rows it made, or null when another server had it.
   */
  async function backfillSignups() {
    if (!on() || !signups || !io.signupKeys) return null
    try {
      await signups.insertOne({ _id: SIGNUP_BACKFILL_MARK, at: new Date(now()) })
    } catch (error) {
      if (error?.code === 11000) return null
      throw error
    }
    let made = 0
    for await (const person of people.find({ 'steps.signup': { $exists: true } }, { projection: { _id: 1, 'steps.signup': 1, probe: 1 } })) {
      const day = person.steps?.signup
      if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
      const keys = [...new Set((await io.signupKeys(person._id)) || [])].filter((k) => typeof k === 'string' && k)
      if (!keys.length) continue
      const before = await signups.findOne({ keys: { $in: keys } }, { projection: { _id: 1 } })
      if (before) {
        await signups.updateOne({ _id: before._id }, { $addToSet: { keys: { $each: keys } } }).catch(() => {})
        continue
      }
      try {
        await signups.insertOne({ keys, day, at: new Date(Date.parse(`${day}T00:00:00Z`)), backfill: true, ...(person.probe === true && { probe: true }) })
        made += 1
      } catch (error) {
        if (error?.code !== 11000) throw error
      }
    }
    return made
  }

  /**
   * The first thing an account made (growth.mjs firstMadeOf: its kind and the template it started from, never its
   * content), kept once on its people row (made) and on the account (io.keepFirstMade: users.firstMade { kind,
   * template?, at }). Only for an account the funnel counts (it has a people row: never one whose browser asked not to
   * be tracked). → whether it was kept.
   */
  async function keepMade({ userId, row, source = null }) {
    if (!on() || typeof userId !== 'string' || !userId) return false
    const person = await people.findOne({ _id: userId })
    if (!person || person.made) return false
    const first = firstMadeOf(row, source)
    if (!first) return false
    const result = await people.updateOne({ _id: userId, made: { $exists: false } }, { $set: { made: first } })
    if (!result?.modifiedCount) return false
    if (io.keepFirstMade) await io.keepFirstMade(userId, { ...first, at: new Date(now()), ...(person.probe === true && { probe: true }) })
    return true
  }

  /**
   * A guest signed in to an account (users.handOverGuest): the guest's funnel row says which account it went to
   * (handedOverTo), the account's row lists the guest (guests), and the account's row takes the guest's first visit's
   * details and first thing made when it has none, so a read of the funnel can follow a guest into the account it
   * became. Raw events never hold an account id, so nothing there changes. → whether the guest had a row.
   */
  async function handOver({ guestId, memberId }) {
    if (!on() || typeof guestId !== 'string' || !guestId || typeof memberId !== 'string' || !memberId || guestId === memberId) return false
    const guest = await people.findOne({ _id: guestId })
    if (!guest) return false
    await people.updateOne({ _id: guestId }, { $set: { handedOverTo: memberId, handedOverAt: new Date(now()) } })
    const member = await people.findOne({ _id: memberId })
    if (!member) return true
    await people.updateOne({ _id: memberId }, { $addToSet: { guests: guestId } })
    if (guest.touch && !member.touch && member.source !== EXISTING) await people.updateOne({ _id: memberId, touch: { $exists: false } }, { $set: { touch: guest.touch } })
    if (guest.made && !member.made) await people.updateOne({ _id: memberId, made: { $exists: false } }, { $set: { made: guest.made } })
    return true
  }

  return {
    made: safely(keepMade, false),
    handOver: safely(handOver, false),
    visit: safely(visit, { counted: [] }),
    backfillSignups: safely(backfillSignups, null),
    step: safely(step, false),
    anonymousStep: safely(anonymousStep, false),
    ever: safely(ever, false),
    prompt: safely(prompt, false),
    payStep: safely(payStep, false),
    forget: safely(forget, false),
    agentDoor: safely(agentDoor, { counted: [] }),
    catchUp: safely(catchUp, []),
    recheck,
  }
}

/**
 * The Growth page: the last `weeks` weeks of the aggregate, by source and by week, and paid
 * conversions. rows: the days rows since the first of those weeks.
 */
export function growthSummary(rows, { now = Date.now(), weeks = SUMMARY_WEEKS, topSources = TOP_SOURCES, topCampaigns = TOP_CAMPAIGNS } = {}) {
  const thisWeek = weekOf(dayOf(now))
  const weekList = []
  for (let i = weeks - 1; i >= 0; i -= 1) weekList.push(dayOf(Date.parse(`${thisWeek}T00:00:00Z`) - i * 7 * DAY))
  const since = weekList[0]
  const totals = { steps: emptySteps(), paid: emptyPaid(), agent: emptyAgent(), starter: emptyStarter(), prompts: emptyPrompts(), foundUs: { choices: emptyFoundUs(), agents: emptyFoundUsAgents() } }
  const foundUsBySource = new Map()
  const countFoundUs = (row) => {
    const n = Number(row.n) || 0
    const kind = foundUsStepKind(row.step, row.kind)
    if (!n || !kind) return
    if (row.step === 'found-us-agent') {
      totals.foundUs.agents[kind] += n
      return
    }
    totals.foundUs.choices[kind] += n
    const source = row.source || DIRECT
    const bySource = foundUsBySource.get(source) || { source, choices: emptyFoundUs() }
    bySource.choices[kind] += n
    foundUsBySource.set(source, bySource)
  }
  const bySource = new Map()
  const byWeek = new Map(weekList.map((week) => [week, { week, steps: emptySteps(), paid: emptyPaid(), agent: emptyAgent(), starter: emptyStarter(), prompt: emptyPrompt() }]))
  const campaigns = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    // the free agent allowance's side steps: totals and weeks only, never in the funnel's shares
    if (row && typeof row.day === 'string' && row.day >= since && AGENT_STEPS.includes(row.step)) {
      const n = Number(row.n) || 0
      totals.agent[row.step] += n
      const w = byWeek.get(row.week || weekOf(row.day))
      if (w) w.agent[row.step] += n
      continue
    }
    // the agent starters' side steps (agent-starters.mjs): totals and weeks only, whatever their kind
    if (row && typeof row.day === 'string' && row.day >= since && STARTER_STEPS.includes(row.step)) {
      const n = Number(row.n) || 0
      totals.starter[row.step] += n
      const w = byWeek.get(row.week || weekOf(row.day))
      if (w) w.starter[row.step] += n
      continue
    }
    // the paid funnel's prompts: by moment (and offer) in the totals, by door; shown, clicked and converted by week
    if (row && typeof row.day === 'string' && row.day >= since && PROMPT_STEPS.includes(row.step)) {
      const n = Number(row.n) || 0
      const parsed = readPromptKind(row.kind)
      if (!n || !parsed) continue
      const [field, perOffer] = PROMPT_FIELDS[row.step]
      if (perOffer !== (parsed.offer !== null)) continue
      const moment = totals.prompts[parsed.moment]
      if (perOffer) moment[field][parsed.offer] += n
      else moment[field] += n
      const w = byWeek.get(row.week || weekOf(row.day))
      if (w) w.prompt[field] += n
      continue
    }
    // how they heard about Slatebox (found-us.mjs): by choice and by agent in the totals, and each choice by the source
    // that first brought the browser (an agent's answer under "direct" is a referral the beacon could not see)
    if (row && typeof row.day === 'string' && row.day >= since && FOUND_US_STEPS.includes(row.step)) {
      countFoundUs(row)
      continue
    }
    if (!row || typeof row.day !== 'string' || row.day < since || !STEPS.includes(row.step)) continue
    const n = Number(row.n) || 0
    if (!n) continue
    const week = row.week || weekOf(row.day)
    const source = row.source || DIRECT
    const s = bySource.get(source) || { source, steps: emptySteps(), paid: emptyPaid() }
    const w = byWeek.get(week)
    const paidKind = row.step === 'paid' && PAID_KINDS.includes(row.kind) ? row.kind : null
    if (row.step === 'paid' && row.kind && !paidKind) continue
    if (paidKind) {
      s.paid[paidKind] += n
      totals.paid[paidKind] += n
      if (w) w.paid[paidKind] += n
    } else {
      s.steps[row.step] += n
      totals.steps[row.step] += n
      if (w) w.steps[row.step] += n
    }
    bySource.set(source, s)
    if (row.campaign && !paidKind) {
      const key = `${source}|${row.campaign}`
      const c = campaigns.get(key) || { source, campaign: row.campaign, landing: 0, signup: 0, paid: 0 }
      if (row.step === 'landing' || row.step === 'signup' || row.step === 'paid') c[row.step] += n
      campaigns.set(key, c)
    }
  }
  const weight = (s) => s.steps.landing + s.steps.visit + s.steps.signup * 10 + s.steps.paid * 100
  const sorted = [...bySource.values()].sort((a, b) => weight(b) - weight(a) || a.source.localeCompare(b.source))
  const top = sorted.slice(0, topSources)
  const rest = sorted.slice(topSources)
  if (rest.length) {
    const others = { source: `${rest.length} more`, rolledUp: true, steps: emptySteps(), paid: emptyPaid() }
    for (const s of rest) {
      for (const step of STEPS) others.steps[step] += s.steps[step]
      for (const kind of PAID_KINDS) others.paid[kind] += s.paid[kind]
    }
    top.push(others)
  }
  return {
    since,
    weeks: weekList.length,
    steps: STEPS,
    paidKinds: PAID_KINDS,
    agentSteps: AGENT_STEPS,
    starterSteps: STARTER_STEPS,
    promptMoments: PROMPT_MOMENTS,
    momentOffers: MOMENT_OFFERS,
    totals,
    bySource: top,
    byWeek: [...byWeek.values()],
    foundUsChoices: FOUND_US_CHOICES,
    foundUsAgents: FOUND_US_AGENTS,
    foundUsBySource: [...foundUsBySource.values()].map((row) => ({ ...row, n: FOUND_US_CHOICES.reduce((t, c) => t + row.choices[c], 0) }))
      .sort((a, b) => b.n - a.n || a.source.localeCompare(b.source)).slice(0, topSources),
    campaigns: [...campaigns.values()].sort((a, b) => b.landing - a.landing || b.signup - a.signup || a.source.localeCompare(b.source)).slice(0, topCampaigns),
  }
}

export async function ensureGrowthIndexes({ events, days, people, signups = null }) {
  await events.createIndex({ at: 1 }, { expireAfterSeconds: RAW_TTL_DAYS * 86400 })
  await days.createIndex({ at: 1 }, { expireAfterSeconds: AGGREGATE_TTL_DAYS * 86400 })
  await days.createIndex({ day: 1 })
  await people.createIndex({ at: 1 }, { expireAfterSeconds: PEOPLE_TTL_DAYS * 86400 })
  if (signups) {
    await signups.createIndex({ at: 1 }, { expireAfterSeconds: SIGNUP_TTL_DAYS * 86400 })
    // a deleted account's row goes SIGNUP_GONE_DAYS after the deletion (forget)
    await signups.createIndex({ goneAt: 1 }, { expireAfterSeconds: SIGNUP_GONE_DAYS * 86400 })
    // one person, one row: no identity key on two rows (the backfill mark has no keys, so it is left out)
    await signups.createIndex({ keys: 1 }, { unique: true, partialFilterExpression: { keys: { $exists: true } } })
    await signups.createIndex({ day: 1 })
  }
}
