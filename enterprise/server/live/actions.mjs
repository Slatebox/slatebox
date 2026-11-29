// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// live.* as registry actions, called by the app's Listen to a call (DDP). live.status says whether
// this person may start listening here and why not; live.usage is their month of listening minutes.
// Guests may ask, so they are told to sign up rather than refused. Reads keep no activity log entry
// (the registry refuses an audit spec on a read). live.open hands out a ticket for the listen socket
// (open.mjs): a person only, never a token or a guest; the session it opens records
// live.session.started at hello (session.mjs), not here, since a ticket that is never used starts nothing.
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { MESSAGE_CODES } from '../../common/live/words.mjs'
import { BROWSER_SOURCES, LIVE_PATH } from '../../common/live/protocol.mjs'
import { LIVE_PLANS } from './entitlement.mjs'
import { LiveError } from './open.mjs'

const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const open = (properties) => ({ type: 'object', properties, additionalProperties: true })
const minutes = { type: ['integer', 'null'], minimum: 0 }
const plan = { type: ['string', 'null'], enum: [...LIVE_PLANS, null] }
const base = { toolset: 'live', principals: ['person', 'guest'], mounts: { ddp: true }, kind: 'read' }

const ID = { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9_-]+$' }

/** The actions, over a getter for the running services (set at server start): { status, usage, open }. */
export function liveActions(service) {
  const call = (fn) => async (principal, input, ctx) => ({ status: 200, body: await fn(service(), principal, input, ctx) })
  return [
    defineAction({
      ...base,
      id: 'live.status',
      title: 'Listening to calls: can it start',
      description: 'Whether you may let the Slatebox agent listen to a call here (on shareId\'s slate, when given): available, your plan (self-host, pro or business), the listening minutes left this month and the month\'s amount (null where minutes are not counted), a Business team\'s pool, and when not available a code and the sentence to show. zoom says which Zoom pieces are turned on on this server.',
      input: obj({ shareId: { type: 'string', minLength: 1, maxLength: 80, description: 'The slate\'s share id, as in its address.' } }),
      output: open({
        available: { type: 'boolean' }, plan, minutesLeft: minutes, minutesPerMonth: minutes,
        pool: open({ members: { type: 'integer' }, minutesUsed: { type: 'integer' }, yourMinutes: { type: 'integer' } }),
        code: { type: 'string', enum: MESSAGE_CODES }, message: { type: 'string' }, lapsed: { type: 'boolean' },
        zoom: obj({ rtms: { type: 'boolean' }, panel: { type: 'boolean' }, import: { type: 'boolean' } }, ['rtms', 'panel', 'import']),
      }),
      handler: call((s, p, i, ctx) => s.status(p, { shareId: i.shareId ?? null }, ctx)),
    }),
    defineAction({
      ...base,
      id: 'live.usage',
      title: 'Listening to calls: this month',
      description: 'Your listening minutes this month (UTC): the month, your plan, whether minutes are counted here, the month\'s amount, used and left, and for a Business team your own share of its pool.',
      input: obj({}),
      output: open({
        month: { type: 'string' }, plan, metered: { type: 'boolean' }, minutesPerMonth: minutes, minutesUsed: minutes, minutesLeft: minutes,
        yourMinutes: minutes, members: { type: 'integer' }, code: { type: 'string' },
      }),
      handler: call((s, p) => s.usage(p)),
    }),
    defineAction({
      id: 'live.open',
      title: 'Listening to calls: start',
      description: `A single-use ticket (60 seconds) for the listen socket at ${LIVE_PATH}, to let the Slatebox agent listen to a call and build this slate from it as you. Name the slate by slateId or shareId; source is where the audio comes from (${BROWSER_SOURCES.join(' or ')}). You need to be able to edit the slate; the same checks as live.status run first.`,
      toolset: 'live',
      kind: 'write',
      changesNoSlate: true,
      principals: ['person'],
      mounts: { ddp: true },
      input: obj({ slateId: ID, shareId: ID, source: { type: 'string', enum: [...BROWSER_SOURCES] } }, ['source']),
      output: open({ ticket: { type: 'string' }, expiresAt: { type: 'string' }, path: { type: 'string' }, v: { type: 'integer' }, source: { type: 'string' }, slateId: { type: 'string' } }),
      audit: { inside: 'the session records live.session.started at hello (enterprise/server/live/session.mjs), not when a ticket is handed out' },
      handler: async (principal, input) => {
        try {
          const out = await service().open(principal, input)
          return { status: 200, body: { ...out, expiresAt: new Date(out.expiresAt).toISOString() } }
        } catch (error) {
          if (error instanceof LiveError) throw problem(error.status, error.code, error.message)
          throw error
        }
      },
    }),
  ]
}
