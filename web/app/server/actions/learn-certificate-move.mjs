// Moving a class account's certificates to its holder's own account (server/learn/certificate-move.mjs): in the app
// only. These actions are mounted on DDP (the app's Meteor methods) and nowhere else: no /api/v1 route, no MCP tool, no
// exec script, no CLI command. An agent may list and explain certificates (learn.certificates, learn.getCertificate),
// never ask for or confirm a move: the token never leaves the browser (the parity exception, docs/courses.md).
//   learn.certificateMoveStatus   a class account: may its certificates move, how many wait, did some move
//   learn.requestCertificateMove  your own account: a request the class account confirms (15 minutes)
//   learn.previewCertificateMove  the class account: how many go, and to which account
//   learn.confirmCertificateMove  the class account: move them
//   rosters.setCertificateMoves   the school's switch, by a person at the school (rosters.setPolicy refuses the field)
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'

const TOOLSET = 'learning'
const movePart = (deps) => {
  const move = deps.learn?.certificates?.move
  if (!move) throw problem(501, 'not_available', 'Moving certificates is not available on this server.')
  return move
}
const run = async (fn) => {
  try {
    return await fn()
  } catch (error) {
    throw error?.name === 'LearnError' ? problem(error.status, error.code, error.message) : error
  }
}
// the person themself in the app: never a token (an API key, an agent's or an MCP connection's)
const viaOf = (principal) => (principal?.kind === 'person' && !principal.tokenId ? 'app' : 'api')
const tokenInput = { type: 'string', minLength: 43, maxLength: 43, pattern: '^[A-Za-z0-9_-]+$', description: 'The request your own account made.' }
const APP_ONLY = { off: 'the move itself is recorded by the certificates core (learn.certificate_moved), without the personal account' }
const common = { toolset: TOOLSET, principals: ['person'], mounts: { ddp: true }, successStatus: 200 }

export const learnCertificateMoveStatus = defineAction({
  ...common,
  id: 'learn.certificateMoveStatus',
  title: 'Can my certificates move',
  description: 'In a class account: whether its school lets its certificates move to the student\'s own account, how many could move, and whether some did.',
  kind: 'read',
  scope: 'projects:read',
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: { type: 'object', properties: { canMove: { type: 'boolean' }, canReceive: { type: 'boolean' }, waiting: { type: 'integer' }, moved: { type: 'boolean' } }, required: ['canMove', 'canReceive'] },
  handler: (principal, input, { deps }) => run(() => movePart(deps).status(principal)),
})

export const learnRequestCertificateMove = defineAction({
  ...common,
  id: 'learn.requestCertificateMove',
  title: 'Bring certificates from a class account',
  description: 'In your own account: makes a request, for 15 minutes, that your class account confirms after you sign in to it.',
  kind: 'write',
  scope: 'projects:write',
  idempotent: false,
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: { type: 'object', properties: { token: { type: 'string' }, expiresAt: { type: 'string' } }, required: ['token', 'expiresAt'] },
  audit: APP_ONLY,
  handler: (principal, input, { deps }) => run(() => movePart(deps).request(principal, { via: viaOf(principal) })),
})

export const learnPreviewCertificateMove = defineAction({
  ...common,
  id: 'learn.previewCertificateMove',
  title: 'Where the certificates go',
  description: 'In the class account: how many certificates would move, and the account they go to (first name, last initial, how it signs in).',
  kind: 'read',
  scope: 'projects:read',
  input: { type: 'object', properties: { token: tokenInput }, required: ['token'], additionalProperties: false },
  output: {
    type: 'object',
    properties: { count: { type: 'integer' }, to: { type: 'object', properties: { name: { type: 'string' }, signIn: { type: 'string' } }, required: ['name', 'signIn'] } },
    required: ['count', 'to'],
  },
  handler: (principal, input, { deps }) => run(() => movePart(deps).preview(principal, { token: input.token, via: viaOf(principal) })),
})

export const learnConfirmCertificateMove = defineAction({
  ...common,
  id: 'learn.confirmCertificateMove',
  title: 'Move the certificates',
  description: 'In the class account: moves its certificates to the account that made the request. Repeating it finishes what is left.',
  kind: 'write',
  scope: 'projects:write',
  idempotent: true,
  input: { type: 'object', properties: { token: tokenInput }, required: ['token'], additionalProperties: false },
  output: { type: 'object', properties: { moved: { type: 'integer' }, of: { type: 'integer' } }, required: ['moved', 'of'] },
  audit: APP_ONLY,
  handler: (principal, input, { deps }) => run(() => movePart(deps).confirm(principal, { token: input.token, via: viaOf(principal) })),
})

export const rostersSetCertificateMoves = defineAction({
  ...common,
  toolset: 'classes',
  id: 'rosters.setCertificateMoves',
  title: 'Let students move their certificates',
  description: 'For whoever oversees a school district\'s roster, in the app: whether students 13 and older may move their certificates to a personal account. Off at first.',
  kind: 'write',
  scope: 'classes:write',
  idempotent: true,
  input: { type: 'object', properties: { connectionId: { type: 'string', minLength: 1, maxLength: 64 }, on: { type: 'boolean' } }, required: ['connectionId', 'on'], additionalProperties: false },
  output: { type: 'object', properties: { connectionId: { type: 'string' }, policy: { type: 'object' } }, required: ['connectionId'] },
  audit: { inside: 'server/roster/service.mjs records roster.certificateMovesChanged' },
  handler: (principal, input, { deps }) => {
    // a person at the school decides that student records may leave its control: never a token or a script
    if (viaOf(principal) !== 'app') throw problem(403, 'app_only', 'Turn this on in the roster settings in Slatebox.')
    if (!deps.rosters?.setCertificateMoves) throw problem(503, 'unavailable', 'Classes are not available on this server.')
    return deps.rosters.setCertificateMoves(principal, input.connectionId, { on: input.on })
  },
})

export default [learnCertificateMoveStatus, learnRequestCertificateMove, learnPreviewCertificateMove, learnConfirmCertificateMove, rostersSetCertificateMoves]
