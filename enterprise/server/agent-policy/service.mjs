// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A team's agent policy (../../common/agent-policy.mjs) without Meteor: reading it, changing it (a team
// admin; Business on Slatebox Cloud, free on a self-hosted server: the switch in
// imports/api/common/team-security.mjs), and answering the app's checks (web/app/server/agent-policy/hooks.mjs).
// A team whose Business lapses keeps its policy enforced (nothing it blocked opens up on its own);
// changing it waits until Business is back, as single sign-on does.
import { BUSINESS_WORDS } from '/imports/api/common/team-security.mjs'
import { unreadableRefusal } from '/server/agent-policy/hooks.mjs'
import { decide, normalizePolicy, PolicyInputError, POLICY_PROVIDERS, POLICY_LIMITS, POLICY_WORDS, readPolicy } from '../../common/agent-policy.mjs'

export class PolicyRefused extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'PolicyRefused'
    this.status = status
    this.code = code
    if (details !== undefined) this.details = details
  }
}

const refuse = (status, code, message, details) => {
  throw new PolicyRefused(status, code, message, details)
}

// On Slatebox Cloud without Business (the words live beside the switch, in the MIT app)
export const PLAN_WORDS = Object.freeze({ cloud: BUSINESS_WORDS.agentPolicy })

const outsideClient = (principal) => principal?.kind === 'agent' && Boolean(principal.tokenId) && !principal.firstParty

/**
 * deps: {
 *   store: { policyOf(orgId) → stored | null, save(orgId, policy, { by, at }) }
 *   teamPerson(userId) → { _id, orgId, isAdmin } | null
 *   orgOf(userId) → orgId | null   the team they are in now
 *   teamsFor?(userId | null, orgId) → [orgId]   whose rules hold for the request that is running: the slate's team's, for
 *                              everybody who asks there (guests and people of other teams too), and the page's
 *   gateOn(orgId) → boolean   (team-security.mjs teamSecurityOn: Business on Cloud, always on a self-hosted server)
 *   cloud: boolean
 *   audit(entry, { userId }) → the activity log (agent.blocked, team.agentPolicyChanged)
 *   now?, cacheMs?, blockedEveryMs?
 * }
 */
export function createAgentPolicyService({ store, teamPerson, orgOf, teamsFor = async (_userId, orgId) => [orgId], gateOn, cloud = false, audit = async () => {}, now = Date.now, cacheMs = 15_000, blockedEveryMs = 10 * 60_000 }) {
  const policies = new Map() // orgId → { at, policy }
  const teams = new Map() // userId → { at, orgId }
  const recorded = new Map() // userId|rule|what → when its agent.blocked entry was last written

  // Each read falls back to the last answer it had when the store cannot be read (a stale policy is still
  // the team's policy); with no earlier answer it throws, and refusal() stops the request (fail closed).
  async function teamOf(userId) {
    const hit = teams.get(userId)
    if (hit && now() - hit.at < cacheMs) return hit.orgId
    let orgId
    try {
      orgId = (await orgOf(userId)) || null
    } catch (error) {
      if (hit) return hit.orgId
      throw error
    }
    teams.set(userId, { at: now(), orgId })
    if (teams.size > 5000) teams.delete(teams.keys().next().value)
    return orgId
  }

  async function policyFor(orgId) {
    const hit = policies.get(orgId)
    if (hit && now() - hit.at < cacheMs) return hit.policy
    let policy
    try {
      policy = readPolicy(await store.policyOf(orgId))
    } catch (error) {
      if (hit) return hit.policy
      throw error
    }
    policies.set(orgId, { at: now(), policy })
    if (policies.size > 2000) policies.delete(policies.keys().next().value)
    return policy
  }

  // agent.blocked, once per person, rule and action every ten minutes; never for a probe (a page asking
  // whether to offer a part stops nothing). A log that cannot be written never turns a refusal into a yes.
  async function record(userId, orgId, answer, ask) {
    if (ask.probe) return
    const what = ask.actionId || ask.surface || ask.feature || '-'
    const key = `${userId}|${answer.rule}|${what}`
    const last = recorded.get(key)
    if (last && now() - last < blockedEveryMs) return
    recorded.set(key, now())
    if (recorded.size > 5000) recorded.delete(recorded.keys().next().value)
    try {
      await audit({
        action: 'agent.blocked',
        ...(orgId && { orgId }),
        details: { reason: answer.rule, ...(ask.actionId && { actionId: ask.actionId }), ...(ask.surface && { surface: ask.surface }) },
      }, { userId })
    } catch (error) {
      console.error('[agent-policy] agent.blocked could not be recorded:', error?.message || error) // eslint-disable-line no-console
    }
  }

  async function member(principal, orgId) {
    const person = principal?.userId ? await teamPerson(principal.userId) : null
    if (!person || !person.orgId || person.orgId !== orgId) refuse(404, 'not_found', 'That team is not yours.')
    return person
  }

  async function view(person, orgId) {
    const available = await gateOn(orgId)
    const stored = await store.policyOf(orgId)
    return {
      orgId,
      policy: readPolicy(stored),
      available,
      cloud,
      canChange: Boolean(person.isAdmin && available),
      providers: [...POLICY_PROVIDERS],
      limits: { ...POLICY_LIMITS },
      ...(stored?.updatedAt && { updatedAt: new Date(stored.updatedAt).toISOString() }),
    }
  }

  return {
    /** The team's policy, for any member (so people and their agents can read why something was refused). */
    async get(principal, { orgId }) {
      return view(await member(principal, orgId), orgId)
    },

    /** A team admin replaces the policy (fields left out take their defaults). */
    async set(principal, { orgId, policy: input }) {
      const person = await member(principal, orgId)
      if (!person.isAdmin) refuse(403, 'forbidden', 'Only an owner or admin of this team can change its agent policy.')
      if (!(await gateOn(orgId))) refuse(403, 'plan_required', PLAN_WORDS.cloud)
      // The clients a policy keeps to reading cannot loosen it themselves.
      if (outsideClient(principal) && (await policyFor(orgId)).outsideClients === 'read') refuse(403, 'policy_blocked', POLICY_WORDS.ownRule, { rule: 'outsideClients' })
      let policy
      try {
        policy = normalizePolicy(input)
      } catch (error) {
        if (error instanceof PolicyInputError) refuse(400, 'invalid_request', error.message, error.field ? { field: error.field } : undefined)
        throw error
      }
      await store.save(orgId, policy, { by: principal.userId, at: new Date(now()) })
      policies.delete(orgId)
      await audit({ action: 'team.agentPolicyChanged', target: { type: 'team', id: orgId }, orgId }, { userId: principal.userId })
      return view(person, orgId)
    },

    /**
     * The app's check (hooks.mjs refusal): what the person's team's policy says to this ask. A refusal is
     * recorded in the team's activity log, once per person, rule and action every ten minutes (a probe is
     * answered, never recorded). A policy that cannot be read stops the request (rule 'unreadable') and
     * is logged: governance never silently disappears. Someone known to be in no team has no policy.
     */
    async refusal(userId, ask = {}) {
      let asked = null
      try {
        const current = userId ? await teamOf(userId) : null
        // each of these teams' rules holds, so the strictest does; the refusal goes into the log of the team whose rule it was
        for (const orgId of new Set((await teamsFor(userId || null, current)).filter(Boolean))) {
          asked = orgId
          const said = decide(await policyFor(orgId), ask)
          if (!said) continue
          // somebody who asks on another team's slate is not told it was their own team
          const answer = orgId === current ? said : { ...said, reason: said.reason.replace(/^Your team\b/, 'The team of this slate') }
          await record(userId, orgId, answer, ask)
          return answer
        }
        return null
      } catch (error) {
        console.error(`[agent-policy] the policy for ${asked ? `team ${asked}` : `person ${userId}`} could not be read; the request is stopped:`, error?.message || error) // eslint-disable-line no-console
        const answer = unreadableRefusal()
        await record(userId, asked, answer, ask)
        return answer
      }
    },
  }
}
