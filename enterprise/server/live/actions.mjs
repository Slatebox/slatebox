// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// live.* as registry actions, called by the app's Listen to a call (DDP). Part 1: the read-only
// ones. live.status says whether this person may start listening here and why not; live.usage is
// their month of listening minutes. Guests may ask, so they are told to sign up rather than refused.
// Reads keep no activity log entry (the registry refuses an audit spec on a read).
import { defineAction } from '/server/actions/registry.mjs'
import { MESSAGE_CODES } from '../../common/live/words.mjs'
import { LIVE_PLANS } from './entitlement.mjs'

const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const open = (properties) => ({ type: 'object', properties, additionalProperties: true })
const minutes = { type: ['integer', 'null'], minimum: 0 }
const plan = { type: ['string', 'null'], enum: [...LIVE_PLANS, null] }
const base = { toolset: 'live', principals: ['person', 'guest'], mounts: { ddp: true }, kind: 'read' }

/** The actions, over a getter for the running status service (set at server start). */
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
  ]
}
