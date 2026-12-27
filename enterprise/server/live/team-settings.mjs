// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A team's choices for Slatebox Live (Team settings › Listening to calls), kept on its
// organizations document as `live`, and the switches every way in checks (live.open, the listen
// socket at hello and each minute, live.status, and the Zoom paths):
//   enabled          'The agent may listen to calls' (default on): off, nobody on the team starts it
//   whoMayStart      'everyone', 'admins' (the team's owner and admins) or 'members' (the people in
//                    starters, with the owner and admins)
//   starters         the members who may start it when whoMayStart is 'members'
//   retentionDays    0 to 30 (default 30): how long transcripts are kept. 0: no transcript is ever
//                    written, and the call's ledger is dropped when the session ends
//   allowedProviders the speech-to-text protocols (AI control's LISTEN_PROTOCOLS) the team allows;
//                    empty: whichever this server uses. On Slatebox Cloud a subset of what it offers
//   blockedDomains   host names: listening is refused when the meeting link's host, a Zoom host or a
//                    participant's email address is on one (the name itself or a name under it)
// A person's own switch (Profile: 'Let the agent listen in my calls') is users.liveListenOff: on
// (true) nobody can start the agent as them.
// Where a slate belongs to another team than the person's, both teams' switches apply: the
// strictest wins (a team that turned listening off keeps it off its slates).
// Pure apart from the injected lookups.
import { LISTEN_PROTOCOLS } from '/server/ai-control/providers.mjs'
import { LiveError } from './open.mjs'
import { SETTINGS_WORDS } from '../../common/live/words.mjs'

export const WHO_MAY_START = Object.freeze(['everyone', 'admins', 'members'])
export const TEAM_RETENTION_MAX = 30
export const TEAM_LIMITS = Object.freeze({ blockedDomains: 50, starters: 500 })
export const TEAM_LIVE_DEFAULTS = Object.freeze({
  enabled: true, whoMayStart: 'everyone', starters: Object.freeze([]), retentionDays: TEAM_RETENTION_MAX,
  allowedProviders: Object.freeze([]), blockedDomains: Object.freeze([]),
})
export const TEAM_FIELDS = Object.freeze(Object.keys(TEAM_LIVE_DEFAULTS))

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const USER_ID = /^[A-Za-z0-9_-]{1,64}$/

/** A web domain as a team writes it ('Client.Example', '*.client.example', '@client.example') → 'client.example' | null */
export function domainOf(text) {
  if (typeof text !== 'string') return null
  const name = text.trim().toLowerCase().replace(/^\*\./, '').replace(/^@/, '').replace(/\.$/, '')
  if (!name || name.length > 253) return null
  const labels = name.split('.')
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label)) || !/[a-z]/.test(labels.at(-1))) return null
  return name
}

/** The host of a meeting link, lowercased, or null. */
export function hostOf(link) {
  if (typeof link !== 'string' || !link) return null
  try {
    return new URL(link).hostname.toLowerCase().replace(/\.$/, '') || null
  } catch {
    return null
  }
}

/** Whether host is the domain or a name under it. */
export const onDomain = (host, domain) => Boolean(host && domain) && (host === domain || host.endsWith(`.${domain}`))

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** A team's stored `live`, every field checked: a value that does not fit is the default. Frozen. */
export function teamLive(raw) {
  const v = isObject(raw) ? raw : {}
  const d = TEAM_LIVE_DEFAULTS
  const list = (value, ok, max) => (Array.isArray(value) ? [...new Set(value.filter(ok))].slice(0, max) : [])
  return Object.freeze({
    enabled: typeof v.enabled === 'boolean' ? v.enabled : d.enabled,
    whoMayStart: WHO_MAY_START.includes(v.whoMayStart) ? v.whoMayStart : d.whoMayStart,
    starters: Object.freeze(list(v.starters, (id) => typeof id === 'string' && USER_ID.test(id), TEAM_LIMITS.starters)),
    retentionDays: Number.isInteger(v.retentionDays) && v.retentionDays >= 0 && v.retentionDays <= TEAM_RETENTION_MAX ? v.retentionDays : d.retentionDays,
    allowedProviders: Object.freeze(list(v.allowedProviders, (p) => LISTEN_PROTOCOLS.includes(p), LISTEN_PROTOCOLS.length)),
    blockedDomains: Object.freeze(list(v.blockedDomains, (x) => domainOf(x) === x, TEAM_LIMITS.blockedDomains)),
  })
}

const bad = (_field, message) => new LiveError('invalid', message, 400)

/**
 * A change from Team settings, checked strictly (a wrong value is refused, never quietly replaced),
 * over the team's current settings. offered: the protocols this server offers (Cloud: what it
 * uses now). → the new settings (teamLive's shape) or throws LiveError 400.
 */
export function applyTeamChange(current, change = {}, { offered = LISTEN_PROTOCOLS } = {}) {
  const next = { ...teamLive(current) }
  if (change.enabled !== undefined) {
    if (typeof change.enabled !== 'boolean') throw bad('enabled', 'enabled is true or false.')
    next.enabled = change.enabled
  }
  if (change.whoMayStart !== undefined) {
    if (!WHO_MAY_START.includes(change.whoMayStart)) throw bad('whoMayStart', `whoMayStart is one of ${WHO_MAY_START.join(', ')}.`)
    next.whoMayStart = change.whoMayStart
  }
  if (change.starters !== undefined) {
    if (!Array.isArray(change.starters) || change.starters.length > TEAM_LIMITS.starters || !change.starters.every((id) => typeof id === 'string' && USER_ID.test(id))) throw bad('starters', 'starters is a list of the team\'s members.')
    next.starters = [...new Set(change.starters)]
  }
  if (change.retentionDays !== undefined) {
    if (!Number.isInteger(change.retentionDays) || change.retentionDays < 0 || change.retentionDays > TEAM_RETENTION_MAX) throw bad('retentionDays', `Transcripts are kept 0 to ${TEAM_RETENTION_MAX} days.`)
    next.retentionDays = change.retentionDays
  }
  if (change.allowedProviders !== undefined) {
    const list = change.allowedProviders
    if (!Array.isArray(list) || !list.every((p) => typeof p === 'string' && LISTEN_PROTOCOLS.includes(p) && offered.includes(p))) throw bad('allowedProviders', `allowedProviders lists services this server offers: ${offered.join(', ') || 'none yet'}.`)
    // every offered service ticked is the same as none named: whichever this server uses
    const unique = [...new Set(list)]
    next.allowedProviders = offered.length && offered.every((p) => unique.includes(p)) ? [] : unique
  }
  if (change.blockedDomains !== undefined) {
    if (!Array.isArray(change.blockedDomains) || change.blockedDomains.length > TEAM_LIMITS.blockedDomains) throw bad('blockedDomains', `At most ${TEAM_LIMITS.blockedDomains} domains.`)
    const names = []
    for (const text of change.blockedDomains) {
      const name = domainOf(text)
      if (!name) throw bad('blockedDomains', SETTINGS_WORDS.blockedDomainsBad(String(text).slice(0, 80)))
      names.push(name)
    }
    next.blockedDomains = [...new Set(names)]
  }
  return teamLive(next)
}

/** Whether this person may start the agent under the team's whoMayStart (admin: the team's owner or an admin). */
export function mayStart(team, { userId, admin = false, member = true } = {}) {
  const t = teamLive(team)
  if (t.whoMayStart === 'everyone') return true
  if (!member) return false
  if (admin) return true
  return t.whoMayStart === 'members' && t.starters.includes(userId)
}

/** The blocked domain a call is on (its meeting link, Zoom hosts, participants' emails), or null. */
export function blockedDomain(team, { meetingLink = null, hosts = [], emails = [] } = {}) {
  const { blockedDomains } = teamLive(team)
  if (!blockedDomains.length) return null
  const names = [hostOf(meetingLink), ...hosts.map((h) => (typeof h === 'string' ? h.trim().toLowerCase() : null)), ...emails.map((e) => (typeof e === 'string' && e.includes('@') ? e.split('@').pop().trim().toLowerCase() : null))].filter(Boolean)
  for (const name of names) {
    const hit = blockedDomains.find((domain) => onDomain(name, domain))
    if (hit) return hit
  }
  return null
}

/** Whether the team allows this speech-to-text protocol. */
export const providerAllowed = (team, protocol) => {
  const { allowedProviders } = teamLive(team)
  return !allowedProviders.length || allowedProviders.includes(protocol)
}

/** How long transcripts are kept: the strictest of the teams involved and the server's own most. */
export const retentionOf = (teams, config) => Math.max(0, Math.min(config.retentionDays, ...teams.filter(Boolean).map((t) => teamLive(t).retentionDays)))

/** Whether the person turned off 'Let the agent listen in my calls'. */
export const personOff = (user) => user?.liveListenOff === true

/**
 * The switches open.mjs and status.mjs take, over the teams' stored settings:
 *   teamOf(orgId) → the organization's stored live (or null), isTeamAdmin(userId, orgId) → bool
 *   appsRefusal({ userId, where }) → why this person may send nothing out from that slate (a class's slate, by somebody in
 *     the class: server/classroom/outside-apps.mjs), or null: then nobody listens there for them. importing: a past
 *     meeting only comes in, so that is not asked
 * → { switches({ user, org, slate, meetingLink?, hosts?, emails?, importing? }) → null | { code, message? },
 *     providerAllowed({ user, org, slate, protocol }) → bool,
 *     retentionFor({ user, org, slate }) → days, teams({ user, org, slate }) }
 */
export function createLiveSwitches({ teamOf, isTeamAdmin, config, appsRefusal = async () => null }) {
  // the person's team and the slate's (when it is another team's), with their stored live
  async function teams({ user, org = null, slate = null }) {
    const out = []
    const own = user?.orgId || null
    if (own) out.push({ orgId: own, member: true, live: org && org._id === own ? (org.live ?? (await teamOf(own))) : await teamOf(own) })
    const other = slate?.orgId && slate.orgId !== own ? slate.orgId : null
    if (other) out.push({ orgId: other, member: false, live: await teamOf(other) })
    return out
  }
  return {
    teams,
    async switches({ user, org = null, slate = null, meetingLink = null, hosts = [], emails = [], importing = false }) {
      if (personOff(user)) return { code: 'person-off' }
      const words = slate && !importing ? await appsRefusal({ userId: user?._id, where: { slateId: slate._id } }) : null
      if (words) return { code: 'turned-off', message: words }
      for (const team of await teams({ user, org, slate })) {
        const t = teamLive(team.live)
        if (!t.enabled) return { code: 'team-off' }
        if (t.whoMayStart !== 'everyone') {
          const admin = team.member ? Boolean(await isTeamAdmin(user._id, team.orgId)) : false
          if (!mayStart(t, { userId: user._id, admin, member: team.member })) return { code: 'not-starter' }
        }
        if (blockedDomain(t, { meetingLink, hosts, emails })) return { code: 'blocked-domain' }
      }
      return null
    },
    async providerAllowed({ user, org = null, slate = null, protocol }) {
      for (const team of await teams({ user, org, slate })) if (!providerAllowed(team.live, protocol)) return false
      return true
    },
    async retentionFor({ user, org = null, slate = null }) {
      return retentionOf((await teams({ user, org, slate })).map((t) => t.live ?? {}), config())
    },
  }
}

/**
 * live.team.get and live.team.set, over:
 *   orgs { get(orgId) → { _id, live } | null, setLive(orgId, live, byUserId) }
 *   person(userId) → { user } (user: { _id, orgId })
 *   isTeamAdmin(userId, orgId) → bool: its owner or an admin now (server/common/team-person.js managesTeam)
 *   members(orgId) → [{ userId, name }] (for whoMayStart's list)
 *   offered() → the speech-to-text protocols this server offers
 *   config() → liveConfig now (the server's own most for retention)
 */
export function createLiveTeamSettings({ orgs, person, isTeamAdmin, members = async () => [], offered = async () => [...LISTEN_PROTOCOLS], config }) {
  async function role(principal, orgId) {
    const userId = principal?.kind === 'person' ? principal.userId : null
    const { user = null } = (userId && (await person(userId))) || {}
    if (!user || user.orgId !== orgId) throw new LiveError('not_found', 'That team is not yours.', 404)
    const manager = Boolean(await isTeamAdmin(user._id, orgId))
    return { user, manager }
  }
  const view = async (org, manager) => ({
    orgId: org._id,
    settings: { ...teamLive(org.live), starters: manager ? [...teamLive(org.live).starters] : [] },
    manager,
    retentionMax: Math.min(TEAM_RETENTION_MAX, config().retentionDays),
    offered: await offered(),
    ...(manager && { members: (await members(org._id)).slice(0, TEAM_LIMITS.starters) }),
  })
  return {
    async get(principal, { orgId }) {
      const { manager } = await role(principal, orgId)
      const org = await orgs.get(orgId)
      if (!org) throw new LiveError('not_found', 'That team is not yours.', 404)
      return view(org, manager)
    },
    async set(principal, { orgId, ...change }) {
      const { user, manager } = await role(principal, orgId)
      if (!manager) throw new LiveError('forbidden', SETTINGS_WORDS.onlyAdmins, 403)
      const org = await orgs.get(orgId)
      if (!org) throw new LiveError('not_found', 'That team is not yours.', 404)
      const next = applyTeamChange(org.live, change, { offered: await offered() })
      if (change.starters !== undefined && next.starters.length) {
        const known = new Set((await members(orgId)).map((m) => m.userId))
        if (!next.starters.every((id) => known.has(id))) throw new LiveError('invalid', 'starters lists members of this team only.', 400)
      }
      await orgs.setLive(orgId, { ...next }, user._id)
      return { ...(await view({ ...org, live: next }, true)), retentionDays: next.retentionDays }
    },
  }
}

/**
 * live.me.get and live.me.set: the person's own 'Let the agent listen in my calls'.
 *   person(userId) → { user }, setOff(userId, off) stores users.liveListenOff
 */
export function createLivePersonSwitch({ person, setOff }) {
  const me = async (principal) => {
    const userId = principal?.kind === 'person' ? principal.userId : null
    const { user = null } = (userId && (await person(userId))) || {}
    if (!user || user.isAnonymous === true) throw new LiveError('needs-account', 'Sign in to change this.', 403)
    return user
  }
  return {
    async get(principal) {
      return { listenInMyCalls: !personOff(await me(principal)) }
    },
    async set(principal, { listenInMyCalls }) {
      if (typeof listenInMyCalls !== 'boolean') throw new LiveError('invalid', 'listenInMyCalls is true or false.', 400)
      const user = await me(principal)
      await setOff(user._id, !listenInMyCalls)
      return { listenInMyCalls }
    },
  }
}
