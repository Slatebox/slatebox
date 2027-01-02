/* eslint-disable no-underscore-dangle */
// Team from a shared slate (the live-joins report, 2026-12-10, section 5): when a second, different person is live on a
// slate, its OWNER gets a one-time card, "2 people worked on this together. Add them to your team and keep it in a
// project.", listing who is live now (an account's name; "Guest" for a guest). Add to my team invites them through the
// teams core's own invitation (teams-core.mjs invite: they join only when they accept); Start a project with this slate
// makes a project and moves the slate in (the projects core). A GUEST who was invited sees "Join <owner>'s team to keep
// working here": they sign up, then accept. Never an automatic join.
//
// Pure apart from the injected stores and io (server/teams/from-slate-meteor.js wires Meteor; the tests hand in fakes).
//
// Live presence, not the growth signal: the growth funnel's growthTogether rows (growth/together-core.mjs) deliberately
// hold no identities, and nothing here reads or widens them. Who is live comes from slateLive, written by the room
// token calls (server/methods/collaborators.js collaborators.init and .refresh): one row per person per slate,
// { _id: '<slateId>:<one-way key>', slateId, userId, guest, at }, gone LIVE_TTL_MINUTES after the person's last token.
// It is read only by the slate's owner (the card, Ask Slatebox, team.fromSlate), never counted, never published.
//
// Once per slate: the card's row in togetherCards ({ _id: slateId, ownerId, state, shownAt, at }) is written the first
// time it shows. A reload within CARD_KEEP_MS shows it again; after that, and after Dismiss, Add or Start a project,
// never again for that slate. Staff accounts (metering staff.mjs isStaff) and our own probes (firstTouch.probe) never
// get the card, and are never listed as people to add.
import { sameTime } from '../actions/same-time.mjs'
import { presenceHash } from '../growth/together-core.mjs'
import { TOGETHER_COPY } from '../../imports/api/common/together-card.mjs'
import { everyTeam } from './named-team.mjs'
import { namePart, shownName } from '../../imports/api/common/person-name.mjs'

// a canvas takes a fresh room token about every 15 minutes while open (collaborators.refresh)
export const LIVE_MS = 20 * 60_000
export const LIVE_TTL_MINUTES = 30
// a person's tabs and refreshes write their row at most this often per server process
export const NOTE_EVERY_MS = 60_000
// the card shown, then the page reloaded: it comes back for this long, then never again
export const CARD_KEEP_MS = 30 * 60_000
export const CARD_TTL_DAYS = 400
// at most this many people listed (and invited) from one slate at once
export const MAX_PEOPLE = 12

/** The growth funnel's side steps for this card (growth.mjs TOGETHER_CARD_STEPS), counted for the owner. */
export const CARD_STEPS = Object.freeze({ shown: 'together-card-shown', added: 'together-card-added', project: 'together-card-project' })
export const CARD_STATES = Object.freeze(['shown', 'dismissed', 'added', 'project'])

export class FromSlateProblem extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

export const NOT_OWNER = 'Only the slate\'s owner can add the people on it to a team.'
export const SAVE_FIRST = 'Save your account first: a team needs a saved account.'
export const NO_ONE_HERE = 'No one else is on this slate right now. Share it, and once someone joins you can add them to your team.'
export const CANNOT_INVITE = 'Only a team admin can invite people to this team. Ask your team\'s admin, or make your own team in Team settings.'
export const NOT_FOUND = 'Slate not found or unavailable.'
export const TEAMS_OFF = 'Adding people who already have an account needs more than one team per person on this server. Invite them by email from Team settings.'

const isKey = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
const personName = (account) => shownName(account).slice(0, 80)
/** The owner as a guest sees them: their first name, or "the owner". */
export const ownerLabel = (account) => namePart(account?.profile?.firstName).slice(0, 40) || personName(account) || 'the owner'
const isProbe = (account) => account?.firstTouch?.probe === true

/**
 * live: the slateLive collection (raw: updateOne, find, createIndex). note() is called on every room token; it never
 * throws to the caller and writes a person at most once per NOTE_EVERY_MS per process.
 */
export function createSlateLive({ live, now = () => Date.now(), noteEveryMs = NOTE_EVERY_MS, remember = 20000, log = console }) {
  const noted = new Map()
  async function note({ slateId, personKey, userId = null, guest = true } = {}) {
    if (!isKey(slateId) || !isKey(personKey)) return false
    const _id = `${slateId}:${presenceHash(personKey)}`
    const at = now()
    const last = noted.get(_id)
    if (last && at - last.at < noteEveryMs && last.userId === (userId || null)) return false
    noted.delete(_id)
    noted.set(_id, { at, userId: userId || null })
    if (noted.size > remember) noted.delete(noted.keys().next().value)
    await live.updateOne({ _id }, { $set: { slateId, userId: isKey(userId) ? userId : null, guest: guest !== false, at: new Date(at) } }, { upsert: true })
    return true
  }
  const safely = (input) => note(input).catch((error) => { log.warn?.(`slate live: not noted (${error.message})`); return false })
  /** The rows of people live on a slate now (their last token within LIVE_MS). */
  async function rows(slateId) {
    if (!isKey(slateId)) return []
    return live.find({ slateId, at: { $gt: new Date(now() - LIVE_MS) } }, { sort: { at: -1 }, limit: 50 }).toArray()
  }
  return { note: safely, rows }
}

export async function ensureFromSlateIndexes({ live, cards }) {
  await live.createIndex({ at: 1 }, { expireAfterSeconds: LIVE_TTL_MINUTES * 60 })
  await live.createIndex({ slateId: 1, at: -1 })
  await cards.createIndex({ at: 1 }, { expireAfterSeconds: CARD_TTL_DAYS * 86400 })
}

/**
 * Who else is live on the owner's slate, as the owner may see them: { id, kind: 'member' | 'guest', name }. One entry per
 * account (a person's tabs and devices are one); the owner, staff and our probes are left out; a guest is "Guest",
 * never their key or account. accounts: Map of userId -> account (profile, isAnonymous, firstTouch, emails).
 */
export function othersLive({ ownerId, rows = [], accounts = new Map(), isStaff = () => false }) {
  const people = new Map()
  for (const row of rows) {
    const userId = isKey(row?.userId) ? row.userId : null
    if (userId && userId === ownerId) continue
    const account = userId ? accounts.get(userId) : null
    if (userId && !account) continue
    if (account && (isStaff(account) || isProbe(account) || account.isDisabled === true)) continue
    const member = Boolean(account && account.isAnonymous !== true)
    const key = userId || String(row._id)
    if (people.has(key)) continue
    people.set(key, { id: userId, kind: member ? 'member' : 'guest', name: member ? (personName(account) || 'A member') : 'Guest' })
    if (people.size >= MAX_PEOPLE) break
  }
  // members first, then guests, as the card lists them
  return [...people.values()].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'member' ? -1 : 1))
}

/**
 * Whether the owner's card shows now. → { show, reason, first }. reason (when not shown): 'none' (no slate or viewer),
 * 'not-owner', 'guest-owner', 'staff', 'probe', 'done' (dismissed, added, project), 'seen' (shown before, longer ago
 * than CARD_KEEP_MS), 'alone' (no one else live).
 */
export function cardEligible({ viewer, slate, card = null, others = [], staff = false, now = Date.now() }) {
  if (!viewer?._id || !slate) return { show: false, reason: 'none', first: false }
  if (slate.userId !== viewer._id) return { show: false, reason: 'not-owner', first: false }
  if (viewer.isAnonymous === true) return { show: false, reason: 'guest-owner', first: false }
  if (staff) return { show: false, reason: 'staff', first: false }
  if (isProbe(viewer)) return { show: false, reason: 'probe', first: false }
  if (card && card.state !== 'shown') return { show: false, reason: 'done', first: false }
  if (card && !(now - new Date(card.shownAt ?? 0).valueOf() <= CARD_KEEP_MS)) return { show: false, reason: 'seen', first: false }
  if (!others.length) return { show: false, reason: 'alone', first: false }
  return { show: true, reason: null, first: !card }
}

export { TOGETHER_COPY }

export const defaultTeamName = (owner) => {
  const first = namePart(owner?.profile?.firstName).slice(0, 60)
  return first ? `${first}'s team` : 'My team'
}
export const projectName = (slate) => String(slate?.options?.name || '').trim().slice(0, 120) || 'Our project'

/**
 * stores: { cards } (togetherCards, raw: findOne, updateOne). io: {
 *   slate(shareId) -> { _id, shareId, userId, options: { name }, projectId } | null,
 *   account(userId) -> account | null, accounts(ids) -> Map,
 *   staffCheck() -> (account) -> bool (Slatebox staff: metering staff.mjs isStaff with the domains in force),
 *   rows(slateId) -> slateLive rows (createSlateLive().rows),
 *   team(owner) -> { orgId, name, canInvite } | null (the owner's current team),
 *   makeTeam(owner, name) -> orgId, multi() -> bool,
 *   invite({ orgId, user, invitedBy, slateId }) -> 'new' | 'renewed' | 'member',
 *   openInvitation({ userId, invitedBy, slateId }) -> { _id, orgId } | null,
 *   teamName(orgId) -> string,
 *   createProject(principal, { name }, orgId) -> { projectId, name }: refused when they are not in that team any more, moveSlate(principal, shareId, projectId),
 *   opens(principal, shareId) -> whether they may open that slate,
 *   funnel(ownerId, step) (never throws), now() }
 */
export function createTeamFromSlate({ stores, io }) {
  const { cards } = stores
  const now = () => (io.now ? io.now() : Date.now())

  async function load(shareId) {
    const slate = isKey(shareId) ? await io.slate(shareId) : null
    if (!slate) throw new FromSlateProblem(404, 'not_found', NOT_FOUND)
    return slate
  }

  async function peopleOn(slate) {
    const rows = await io.rows(String(slate._id))
    const ids = [...new Set(rows.map((row) => row.userId).filter(isKey))]
    const accounts = ids.length ? await io.accounts(ids) : new Map()
    return othersLive({ ownerId: slate.userId, rows, accounts, isStaff: await io.staffCheck() })
  }

  async function ownerOf(principal, slate) {
    if (!principal?.userId || principal.userId !== slate.userId) {
      if (io.opens && !(await io.opens(principal, slate.shareId))) throw new FromSlateProblem(404, 'not_found', NOT_FOUND)
      throw new FromSlateProblem(403, 'forbidden', NOT_OWNER)
    }
    const owner = await io.account(principal.userId)
    if (!owner || owner.isAnonymous === true) throw new FromSlateProblem(403, 'save_first', SAVE_FIRST)
    return owner
  }

  const publicPeople = (people) => people.map(({ kind, name }) => ({ kind, name }))

  // Whether Add to my team can work for this owner: a server with one team per person cannot invite an account that
  // has one (every person live here has one, a guest's included), and a team member without the invite permission
  // cannot invite. The card and Ask Slatebox then offer the project only, never a button that always fails.
  async function teamOpen(owner) {
    if (io.multi && !(await io.multi())) return { current: null, open: false }
    const current = await io.team(owner)
    return { current, open: !current || current.canInvite === true }
  }

  /**
   * The canvas asks (owner or guest). Owner: { view: 'owner', count, people } when the card shows (and the first time,
   * its row is written and together-card-shown counted). Guest who was invited from this slate: { view: 'guest', owner,
   * team, invitationId, saved }. Anything else: { view: 'none' }.
   */
  async function card(principal, shareId) {
    const began = performance.now()
    const slate = isKey(shareId) ? await io.slate(shareId) : null
    const none = async () => { await sameTime(began); return { view: 'none' } }
    if (!slate) return none()
    if (!principal?.userId) return { view: 'none' }
    if (principal.userId !== slate.userId) {
      const open = await io.openInvitation({ userId: principal.userId, invitedBy: slate.userId, slateId: String(slate._id) })
      if (!open) return !io.opens || await io.opens(principal, slate.shareId) ? { view: 'none' } : none()
      const [owner, viewer] = await Promise.all([io.account(slate.userId), io.account(principal.userId)])
      if (!owner || !viewer) return { view: 'none' }
      return { view: 'guest', owner: ownerLabel(owner), team: (await io.teamName(open.orgId)) || '', invitationId: open._id, saved: viewer.isAnonymous !== true }
    }
    const viewer = await io.account(principal.userId)
    const row = await cards.findOne({ _id: String(slate._id) })
    // the cheap refusals first: no presence read for a slate whose card is done
    const staff = viewer ? (await io.staffCheck())(viewer) : false
    const early = cardEligible({ viewer, slate, card: row, others: [{}], staff, now: now() })
    if (!early.show) return { view: 'none', reason: early.reason }
    const people = await peopleOn(slate)
    const verdict = cardEligible({ viewer, slate, card: row, others: people, staff: false, now: now() })
    if (!verdict.show) return { view: 'none', reason: verdict.reason }
    if (verdict.first) {
      const at = new Date(now())
      // once per slate: only the call that writes the row counts the step
      // two of the owner's tabs at once: the losing upsert's duplicate key is the same answer (the row is there)
      const result = await cards.updateOne({ _id: String(slate._id) }, { $setOnInsert: { ownerId: slate.userId, state: 'shown', shownAt: at, at } }, { upsert: true })
        .catch((error) => { if (error?.code === 11000) return null; throw error })
      if ((result?.upsertedCount ?? 0) === 1) io.funnel(slate.userId, CARD_STEPS.shown)
    }
    const { open } = await teamOpen(viewer)
    return { view: 'owner', count: people.length + 1, people: publicPeople(people), addTeam: open }
  }

  /** Dismiss: never again for that slate (the owner only). */
  async function dismiss(principal, shareId) {
    const slate = await load(shareId)
    await ownerOf(principal, slate)
    const at = new Date(now())
    await cards.updateOne({ _id: String(slate._id) }, { $set: { state: 'dismissed', at }, $setOnInsert: { ownerId: slate.userId, shownAt: at } }, { upsert: true })
    return { dismissed: true }
  }

  /** The card's state moves on; → true only the first time this slate reaches `state` (its funnel step counts once). */
  async function mark(slate, state) {
    const at = new Date(now())
    const _id = String(slate._id)
    await cards.updateOne({ _id }, { $set: { state, at }, $setOnInsert: { ownerId: slate.userId, shownAt: at } }, { upsert: true })
    const first = await cards.updateOne({ _id, [`${state}At`]: { $exists: false } }, { $set: { [`${state}At`]: at } })
    return (first?.modifiedCount ?? 0) === 1
  }

  /**
   * What team.fromSlate would do, saving nothing (preview; also Ask Slatebox's card). Asked for in words or by an agent,
   * it is not the one-time card: it answers whatever the card's state, but still only to the owner, and only lists
   * people live now.
   */
  async function plan(principal, shareId, { team = true, project = false } = {}) {
    const slate = await load(shareId)
    const owner = await ownerOf(principal, slate)
    const people = await peopleOn(slate)
    const { current, open } = team ? await teamOpen(owner) : { current: null, open: false }
    return {
      shareId: slate.shareId,
      count: people.length + 1,
      people: publicPeople(people),
      team: team ? { name: current?.name || defaultTeamName(owner), make: !current, canInvite: open } : null,
      project: project ? { name: projectName(slate), inProject: Boolean(slate.projectId) } : null,
    }
  }

  /**
   * Add everyone live to the owner's team (an invitation each: they join when they accept; a guest after signing up),
   * and/or start a project with this slate. → { people: [{ kind, name, state }], team, project }.
   * inTeam(current): throws unless the caller asked for this team (teams/named-team.mjs). A new project is made in it too.
   */
  async function run(principal, shareId, { team = true, project = false, inTeam = everyTeam } = {}) {
    const slate = await load(shareId)
    const owner = await ownerOf(principal, slate)
    let orgId = inTeam(owner.orgId)
    const people = await peopleOn(slate)
    const result = { shareId: slate.shareId, count: people.length + 1, people: [], team: null, project: null }
    if (team) {
      if (!people.length) throw new FromSlateProblem(409, 'no_one_here', NO_ONE_HERE)
      let current = await io.team(owner)
      let made = false
      // a server with one team per person cannot invite an account that has one: refuse before making a team
      if (io.multi && !(await io.multi()) && people.some((person) => isKey(person.id))) throw new FromSlateProblem(409, 'teams_off', TEAMS_OFF)
      if (!current) {
        const name = defaultTeamName(owner)
        orgId = await io.makeTeam(owner, name)
        current = { orgId, name, canInvite: true }
        made = true
      }
      if (!current.canInvite) throw new FromSlateProblem(403, 'cannot_invite', CANNOT_INVITE)
      const accounts = await io.accounts(people.map((p) => p.id).filter(isKey))
      for (const person of people) {
        const user = person.id ? accounts.get(person.id) : null
        // a visitor with no account: nothing to invite; the owner asks them to sign up
        if (!user) { result.people.push({ kind: person.kind, name: person.name, state: 'no-account' }); continue }
        const state = await io.invite({ orgId: current.orgId, user, invitedBy: owner._id, slateId: String(slate._id) })
        result.people.push({ kind: person.kind, name: person.name, state: state === 'member' ? 'member' : 'invited' })
      }
      result.team = { name: current.name, made }
      // counted once per slate, however often the card, Ask Slatebox or an agent adds again
      if (await mark(slate, 'added')) io.funnel(slate.userId, CARD_STEPS.added)
    }
    if (project) {
      if (slate.projectId) {
        result.project = { projectId: String(slate.projectId), name: null, made: false }
      } else {
        const made = await io.createProject(principal, { name: projectName(slate) }, orgId)
        await io.moveSlate(principal, slate.shareId, made.projectId)
        result.project = { projectId: made.projectId, name: made.name, made: true }
      }
      if ((await mark(slate, 'project')) && result.project.made) io.funnel(slate.userId, CARD_STEPS.project)
    }
    return result
  }

  return { card, dismiss, plan, run }
}
