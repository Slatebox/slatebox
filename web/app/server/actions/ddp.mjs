// Mounts every action that declares a Meteor method. The method name is the action id, so
// the UI calls the same handler, with the same checks, as the HTTP route does.
// Meteor is passed in (methods, Error, user lookup) so this module loads without it.
import { toActionError } from './errors.mjs'
import { principalFromUser } from './principal.mjs'
import { NO_CALLER } from './registry.mjs'
import { withAuditContext } from '../audit/recorder.mjs'
import { cleanProjectKey } from '../../imports/api/common/project-link-key.mjs'

export function mountDdp(registry, options) {
  const methods = ddpMethodsFor(registry, registry.list(), options)
  options.defineMethods(methods)
  return Object.keys(methods)
}

// Methods that let the same tab's other calls go on beside them: Meteor answers a connection's calls one after another,
// and a tab that emptied its trash showed nothing on any other page until the last slate was gone.
const BESIDE_OTHERS = new Set(['trash.purge', 'trash.purgeAll'])

// Who is refused here is a person on a page with nobody signed in. The registry's own words are for a program with a token.
const NOBODY_SIGNED_IN = 'Sign in to do this.'

// The Meteor methods for the registry's actions (mountDdp, at start).
export function ddpMethodsFor(registry, actions, { makeError, loadUser, scopes }) {
  const methods = {}
  for (const action of actions) {
    if (!action.mounts.ddp) continue
    // A second argument { idempotencyKey } (actions that take one): a method Meteor sends again after
    // a reconnect, or a Try again, is the same request, answered once (the registry's record). And { projectKey }: the
    // project link's key the page was opened with, for the actions that read ctx.projectKey (comments.*); never input.
    // { teamId }: the team the page shows (null: none), for the actions on the person's current team (ctx.teamId,
    // teams/named-team.mjs); never input, so the API and the tools, whose token names the team, need not send one.
    // inPage: a person's own page asks, so an action that reads ctx.inPage counts the project link they came by
    // (projects/arrivals.mjs). Nothing else sets it: a token, the agent and background work get the person's own right.
    methods[action.id] = async function callAction(input, options) {
      if (action.unblock || BESIDE_OTHERS.has(action.id)) this.unblock?.()
      const user = this.userId ? await loadUser(this.userId) : null
      const idempotencyKey = action.idempotency !== 'none' && typeof options?.idempotencyKey === 'string' ? options.idempotencyKey : undefined
      const projectKey = cleanProjectKey(options?.projectKey)
      const teamId = typeof options?.teamId === 'string' || options?.teamId === null ? options.teamId : undefined
      try {
        // The activity log's door and address for what this call records (server/audit/recorder.mjs).
        const result = await withAuditContext({ via: 'app', address: this.connection?.clientAddress || null }, () =>
          registry.run(principalFromUser(user, scopes), action.id, input ?? {}, { idempotencyKey, projectKey, teamId, inPage: true }))
        return result.body
      } catch (error) {
        const failure = toActionError(error, action.failure)
        throw makeError(failure.code, !user && failure.message === NO_CALLER ? NOBODY_SIGNED_IN : failure.message, {
          status: failure.status,
          ...(failure.details !== undefined && { details: failure.details }),
          ...(failure.retryAfter !== undefined && { retryAfter: failure.retryAfter }),
        })
      }
    }
  }
  return methods
}
