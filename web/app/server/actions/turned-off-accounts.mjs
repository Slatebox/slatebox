// Turned-off accounts of a self-hosted server, for its administrator: Admin's people list turns one on here, and a token,
// exec and the CLI call the same action (held for the person to agree). deps.turnOnAccount: teams/turn-on-account.mjs.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'

const serviceOf = (deps) => {
  if (!deps.turnOnAccount) throw problem(501, 'not_available', 'Turned-off accounts are not available on this server.')
  return deps.turnOnAccount
}
const requireAdmin = async (principal, deps, doing) => {
  if (!(await deps.aiControlAdmin(principal.userId))) throw problem(403, 'forbidden', `Only an administrator of this server can ${doing}.`)
}

export const accountsTurnedOff = defineAction({
  id: 'accounts.turnedOff',
  title: 'Turned-off accounts',
  description: 'Lists the accounts that are turned off on this self-hosted server, newest first: each one\'s userId, name, email, whether you can turn it on here (canTurnOn), and words, which say why not, or what turning it on does. While a company directory is connected it turns accounts on and off, so none can be turned on here. Administrators of this server only.',
  toolset: 'admin',
  kind: 'read',
  scope: 'ai:admin:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/accounts/turned-off', operationId: 'listTurnedOffAccounts' } },
  tool: { name: 'list_turned_off_accounts', title: 'List turned-off accounts', description: 'List the turned-off accounts of this self-hosted server and whether each can be turned on here. Administrators only.' },
  input: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200 } }, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      accounts: {
        type: 'array',
        items: {
          type: 'object',
          properties: { userId: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' }, canTurnOn: { type: 'boolean' }, words: { type: 'string' } },
        },
      },
    },
    required: ['accounts'],
  },
  handler: async (principal, input, { deps }) => {
    await requireAdmin(principal, deps, 'see turned-off accounts')
    return serviceOf(deps).list(principal.userId, input)
  },
})

export const accountsTurnOn = defineAction({
  id: 'accounts.turnOn',
  title: 'Turn an account on',
  description: 'Turns a turned-off account on again on this self-hosted server, so the person can sign in; give userId or email. Still in a team, they are back in it and a paid seat counts for them again. Slates that were handed to somebody else stay with them. Refused while a company directory is connected (turn the account on there) and for a student account. Look at accounts.turnedOff first and tell the person what it says. Written to the activity log. Administrators of this server only.',
  toolset: 'admin',
  kind: 'write',
  scope: 'ai:admin',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/accounts/turn-on', operationId: 'turnAccountOn' } },
  tool: { name: 'turn_account_on', title: 'Turn an account on', description: 'Turn a turned-off account on again on this self-hosted server. A person agrees first. Administrators only.' },
  confirm: true,
  idempotency: 'optional',
  successStatus: 200,
  input: {
    type: 'object',
    properties: { userId: { type: 'string', minLength: 1, maxLength: 64 }, email: { type: 'string', minLength: 3, maxLength: 254 } },
    additionalProperties: false,
  },
  output: { type: 'object', properties: { userId: { type: 'string' }, on: { type: 'boolean' }, teams: { type: 'integer', description: 'How many teams they are back in.' } }, required: ['userId', 'on', 'teams'] },
  handler: async (principal, input, { deps }) => {
    await requireAdmin(principal, deps, 'turn an account on')
    return serviceOf(deps).turnOn(principal.userId, input)
  },
})

export default [accountsTurnedOff, accountsTurnOn]
